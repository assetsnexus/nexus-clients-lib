import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SPEECH_CHUNKING_CONFIG,
  hashContent,
  nextSpeechChunk,
  splitSpeechChunks,
  voiceActivityStore,
  type ChatTurn,
  type SpeechChunkingConfig,
  type VoiceActivityStore as VoiceActivityStoreType,
} from '@nexus/chat-core';
import {
  createAutoSpeakQueue,
  type AutoSpeakController,
  type AutoSpeakQueue,
  type AutoSpeakState,
} from '../chrome/auto-speak.js';
import { spokenContentKey, spokenTurnKey } from '../chrome/auto-voice.js';
import type { VoiceInterruptPolicy } from '../chrome/voice-interrupt.js';

export type UseAutoSpeakOptions = {
  /** The conversation this surface is bound to. Null disables the store rail. */
  conversationId: string | null;
  /** The agent the surface is bound to. */
  agentId: string | null;
  /** Create a speak controller for an agent. */
  createController: (agentId: string | null) => AutoSpeakController;
  /** Read the interrupt policy fresh. */
  getInterruptPolicy?: () => VoiceInterruptPolicy;
  /** The current turns. */
  turns: ChatTurn[];
  /** Whether the model is still streaming. */
  streaming: boolean;
  /** Whether auto-voice is enabled. */
  autoVoice: boolean;
  /**
   * Whether THIS surface owns the auto-speak rail. A host that mounts both a
   * composer and a voice layout in the same window must designate exactly one
   * owner, or the same reply is spoken twice. Defaults to true.
   */
  enabled?: boolean;
  /** Chunking policy (default: on, paragraphs, skip tables/code). */
  chunkingConfig?: SpeechChunkingConfig;
  /**
   * Soft-disable auto-voice after this much local inactivity (default 15 min).
   * Remote messages/notifications do not reset the timer; a local send does.
   */
  idleTimeoutMs?: number;
  /** Override the shared store (tests / an isolated app instance). */
  store?: VoiceActivityStoreType;
};

export type UseAutoSpeakResult = {
  /** The queue. */
  queue: AutoSpeakQueue;
  /** The current speaking state. */
  speaking: boolean;
  speakingText: string | null;
  speakingTurnId: string | null;
  /** Cancel playback and drop everything queued. */
  cancel: () => void;
  /** Apply the interruption policy to a user send. */
  interrupt: () => void;
  /** True when auto-voice is soft-disabled after local inactivity. */
  standby: boolean;
};

/**
 * Event-driven auto-speak rail.
 *
 * One hook owns the queue, the streaming chunk flush, and the store wiring so
 * the composer (main chat) and the voice layout (companion / voice pane) cannot
 * drift apart:
 *
 * - While the model streams, complete chunks (paragraphs, else sentences) are
 *   spoken immediately instead of waiting for the whole reply.
 * - The queue reports `speaking-start` / `speaking-end` / `chunk-progress` to
 *   the shared store so a conversation list can show a live mic, a companion can
 *   render the current chunk as a subtitle, and the chat can highlight the
 *   section being played.
 * - A `cancel-speech` event from any surface (the list icon, another window)
 *   stops playback here too.
 * - Turning auto-voice off cancels playback immediately.
 */
export function useAutoSpeak(options: UseAutoSpeakOptions): UseAutoSpeakResult {
  const {
    conversationId,
    agentId,
    createController,
    getInterruptPolicy,
    turns,
    streaming,
    autoVoice,
    enabled = true,
    chunkingConfig = DEFAULT_SPEECH_CHUNKING_CONFIG,
    idleTimeoutMs = 15 * 60 * 1000,
    store = voiceActivityStore,
  } = options;

  // Keep the latest callbacks in refs so the queue is created once and never
  // rebuilt on a render (rebuilding would drop in-flight speech).
  const createControllerRef = useRef(createController);
  createControllerRef.current = createController;
  const getInterruptPolicyRef = useRef(getInterruptPolicy);
  getInterruptPolicyRef.current = getInterruptPolicy;
  const agentIdRef = useRef(agentId);
  agentIdRef.current = agentId;
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;
  const chunkingConfigRef = useRef(chunkingConfig);
  chunkingConfigRef.current = chunkingConfig;

  const queueRef = useRef<AutoSpeakQueue | null>(null);
  if (queueRef.current === null) {
    queueRef.current = createAutoSpeakQueue({
      createController: (agent) => createControllerRef.current(agent),
      getInterruptPolicy: () => getInterruptPolicyRef.current?.() ?? 'skip_current',
      parallel: chunkingConfigRef.current.parallel,
    });
  }
  const queue = queueRef.current;

  const [state, setState] = useState<AutoSpeakState>(() => queue.getState());

  // Mirror the queue's speaking state into React state and the shared store.
  useEffect(() => {
    const unsubscribe = queue.subscribe((next) => {
      setState(next);
      const conv = conversationIdRef.current;
      if (!conv) return;
      if (next.speaking && next.text) {
        store.speakingStart(conv, next.turnId ?? '', next.text, {
          agentId: next.agentId,
          source: 'auto',
          chunk: next.chunk,
          audioUrl: next.audioUrl,
        });
      } else {
        store.speakingEnd(conv, { source: 'auto' });
      }
      if (next.chunk) store.chunkProgress(conv, next.chunk, next.audioUrl);
    });
    return unsubscribe;
  }, [queue, store]);

  // React to a cancel from another surface (list icon, sibling window) and to
  // auto-voice being turned off. Both must stop playback immediately.
  useEffect(() => {
    if (!conversationId) return;
    const unsubscribe = store.subscribe((event) => {
      if (event.conversationId !== conversationId) return;
      if (event.type === 'cancel-speech') {
        queue.cancel();
        return;
      }
      if (event.type === 'auto-voice-toggle' && !event.enabled) {
        queue.cancel();
      }
    });
    return unsubscribe;
  }, [conversationId, queue, store]);

  // A host that drives the toggle through the `autoVoice` prop (rather than the
  // store) must still stop playback the moment it turns off — otherwise the
  // current utterance keeps playing after the user disabled auto-voice.
  useEffect(() => {
    if (!autoVoice) queue.cancel();
  }, [autoVoice, queue]);

  // Streaming chunk flush: speak completed chunks while streaming.
  const spokenCharsRef = useRef<Map<string, number>>(new Map());
  const chunkIndexRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    if (!autoVoice || !enabled) return;
    // Only the LAST turn may be spoken. While a new turn is starting/streaming
    // the last turn is the (possibly empty) assistant placeholder or the user
    // turn — never fall back to the previous completed reply, or it replays old
    // audio while the new response is still being prepared.
    const last = turns[turns.length - 1];
    if (!last || last.role !== 'assistant' || !last.text?.trim()) return;
    const text = last.text.trim();
    const key = spokenTurnKey(last);
    const conv = conversationIdRef.current;
    // A completed turn whose content was already spoken must not be replayed
    // when a history reload hands it back under a fresh turn id. The guard lives
    // on the store so a remount (companion window, voice-mode switch) does not
    // replay either.
    const contentKey = spokenContentKey(text);
    if (!streaming && conv && store.isSpoken(conv, contentKey)) return;
    // Only autoplay a reply to a user turn THIS client sent. A reply to a
    // message sent from the portal / another device must not be spoken here.
    const lastIndex = turns.lastIndexOf(last);
    const precedingUser = [...turns.slice(0, lastIndex)]
      .reverse()
      .find((turn) => turn.role === 'user');
    if (
      conv &&
      precedingUser &&
      !store.isLocalUserTurn(conv, hashContent(precedingUser.text || ''))
    ) {
      store.markSpoken(conv, contentKey);
      return;
    }
    // Idle standby: no local chat activity for the timeout → soft-disabled.
    // Mark the skipped reply so it does not replay when the next turn re-arms.
    if (conv && store.isStandby(idleTimeoutMs)) {
      store.markSpoken(conv, contentKey);
      return;
    }
    // Enqueue EVERY chunk that is available now, not one per effect run. A
    // token-by-token stream otherwise prepares each chunk only after the
    // previous one finished playing (the long inter-chunk pause), and the tail
    // after the stream ends is never enqueued at all.
    let alreadySpoken = spokenCharsRef.current.get(key) ?? 0;
    const total = splitSpeechChunks(text, chunkingConfigRef.current).length;
    let index = chunkIndexRef.current.get(key) ?? 0;
    for (;;) {
      const chunk = nextSpeechChunk(text, alreadySpoken, streaming, chunkingConfigRef.current);
      if (!chunk) break;
      alreadySpoken = chunk.to;
      spokenCharsRef.current.set(key, alreadySpoken);
      const chunkIndex = index;
      index += 1;
      chunkIndexRef.current.set(key, index);
      if (chunk.skip) {
        // Advance past a table/code block without speaking it, but still report
        // the range so the UI can mark it as handled.
        if (conv) {
          store.chunkProgress(conv, {
            index: chunkIndex,
            total,
            from: chunk.from,
            to: chunk.to,
            status: 'done',
          });
        }
        continue;
      }
      queue.speak(chunk.text, agentIdRef.current, last.id ?? null, {
        index: chunkIndex,
        total,
        from: chunk.from,
        to: chunk.to,
      });
    }
    if (!streaming && alreadySpoken >= text.length && conv) store.markSpoken(conv, contentKey);
  }, [autoVoice, enabled, streaming, turns, queue, store, idleTimeoutMs]);

  // Standby: re-evaluate when the idle deadline passes (and whenever a turn
  // arrives, which is how a local send re-arms auto-voice). Standby only means
  // anything while auto-voice is ON — an off toggle must not keep the standby
  // look (it would read as "still green" and the click would look inert).
  const [standby, setStandby] = useState(() => autoVoice && store.isStandby(idleTimeoutMs));
  useEffect(() => {
    const evaluate = () => setStandby(autoVoice && store.isStandby(idleTimeoutMs));
    evaluate();
    const lastActivity = store.getLastLocalActivityAt();
    if (lastActivity == null) return;
    const remaining = Math.max(0, lastActivity + idleTimeoutMs - Date.now());
    const timer = setTimeout(evaluate, remaining + 1000);
    (timer as { unref?: () => void }).unref?.();
    return () => clearTimeout(timer);
  }, [store, idleTimeoutMs, turns, streaming, autoVoice]);

  const cancel = useCallback(() => {
    queue.cancel();
  }, [queue]);

  const interrupt = useCallback(() => {
    queue.interrupt();
  }, [queue]);

  return {
    queue,
    speaking: state.speaking,
    speakingText: state.text,
    speakingTurnId: state.turnId,
    cancel,
    interrupt,
    standby,
  };
}
