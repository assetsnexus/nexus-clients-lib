/**
 * Auto-speak queue.
 *
 * TTS / auto-voice is an OPTIONAL feature: a client that never enables it simply
 * never creates a queue. The queue is the single source of truth for "what is
 * being spoken right now" on the auto-voice rail, so a chat surface can
 * highlight the spoken turn, a companion window can render subtitles, and a
 * conversation list can show a live mic — all without each surface re-deriving
 * the utterance from the turn list.
 *
 * Speech is serialised per agent: a burst reads in order, and a newer reply for
 * the same agent replaces that agent's not-yet-started text (latest wins).
 *
 * Streaming is the exception: when the caller supplies the same `turnId` for
 * consecutive chunks, the chunks are APPENDED rather than replaced, so a reply
 * that is still being generated is spoken chunk-by-chunk without losing the
 * middle. Each chunk carries its character range so the UI can highlight it.
 *
 * The queue never touches audio itself. It drives a controller (the speak-turn
 * controller) and reports state changes; the controller owns playback.
 */

import type { VoiceChunkState } from '@nexus/chat-core';
import {
  normalizeVoiceInterruptPolicy,
  shouldClearQueueOnSend,
  shouldStopOnSend,
  type VoiceInterruptPolicy,
} from './voice-interrupt.js';

/** A controller the queue drives. */
export type AutoSpeakController = {
  /**
   * Speak `text`. `forceRecreate` must be set for every queued chunk: the
   * controller caches the last audio URL and would otherwise replay it for a
   * different chunk (the "repeats the previous output" bug).
   */
  speak(text: string, opts?: { forceRecreate?: boolean }): Promise<void>;
  /** Synthesise without playing (parallel chunk synthesis). */
  prepare?(
    text: string,
    opts?: { signal?: AbortSignal },
  ): Promise<{ audioUrl: string; workloadId: string } | null>;
  /** Play an audio URL produced by {@link prepare}. */
  playPrepared?(audioUrl: string): Promise<void>;
  /** Current controller state (for the played audio URL). */
  getState?(): { audioUrl: string | null };
  cancel(): Promise<void> | void;
};

/** What the queue is speaking right now. */
export type AutoSpeakState = {
  /** True while a chunk is playing or queued. */
  speaking: boolean;
  /** The text currently being spoken (or last spoken). Null when idle. */
  text: string | null;
  /** The turn the current utterance belongs to, when the caller supplied one. */
  turnId: string | null;
  /** The agent the current utterance belongs to. */
  agentId: string | null;
  /** The audio URL currently playing (for a sibling window's muted lip-sync). */
  audioUrl: string | null;
  /** The chunk currently being played (null when not chunked). */
  chunk: VoiceChunkState | null;
};

export type AutoSpeakListener = (state: AutoSpeakState) => void;

export type AutoSpeakChunkRef = {
  index: number;
  total: number;
  from: number;
  to: number;
};

export type AutoSpeakQueue = {
  /** Speak `text` for `agentId`. Replaces this agent's not-yet-started text. */
  speak(
    text: string,
    agentId: string | null,
    turnId?: string | null,
    chunk?: AutoSpeakChunkRef | null,
  ): void;
  /** Apply the interruption policy to a user send. */
  interrupt(): void;
  /** Stop playback and drop everything queued. */
  cancel(): void;
  /** Drop cached controllers (identity switch). */
  reset(): void;
  /** True when a chunk is playing or queued. */
  isBusy(): boolean;
  /** Current speaking state. */
  getState(): AutoSpeakState;
  /** Subscribe to speaking-state changes. Fires immediately with the current state. */
  subscribe(listener: AutoSpeakListener): () => void;
};

const EMPTY_STATE: AutoSpeakState = {
  speaking: false,
  text: null,
  turnId: null,
  agentId: null,
  audioUrl: null,
  chunk: null,
};

type PendingItem = {
  text: string;
  agentId: string | null;
  turnId: string | null;
  chunk: AutoSpeakChunkRef | null;
  /** In-flight parallel synthesis (resolves to the audio URL, or null). */
  prepared?: Promise<{ audioUrl: string; workloadId: string } | null>;
  /** Aborts the parallel synthesis when the item is dropped/cancelled. */
  prepareAbort?: AbortController;
};

function sameChunk(a: VoiceChunkState | null, b: VoiceChunkState | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.index === b.index && a.status === b.status && a.from === b.from && a.to === b.to;
}

export function createAutoSpeakQueue(deps: {
  createController: (agentId: string | null) => AutoSpeakController;
  /**
   * Read fresh on every interrupt so a Settings change applies without
   * recreating the queue.
   */
  getInterruptPolicy?: () => VoiceInterruptPolicy;
  /**
   * Synthesise the next chunk while the current one plays (default true).
   * Falls back to sequential `speak` when the controller has no `prepare`.
   */
  parallel?: boolean;
}): AutoSpeakQueue {
  const controllers = new Map<string, AutoSpeakController>();
  const queue: PendingItem[] = [];
  const listeners = new Set<AutoSpeakListener>();
  let state: AutoSpeakState = { ...EMPTY_STATE };
  let running = false;
  let cancelled = false;

  const keyOf = (agentId: string | null): string => agentId ?? '__default__';

  const emit = (patch: Partial<AutoSpeakState>): void => {
    const next = { ...state, ...patch };
    if (
      next.speaking === state.speaking &&
      next.text === state.text &&
      next.turnId === state.turnId &&
      next.agentId === state.agentId &&
      next.audioUrl === state.audioUrl &&
      sameChunk(next.chunk, state.chunk)
    ) {
      return;
    }
    state = next;
    listeners.forEach((listener) => {
      try {
        listener(state);
      } catch {
        /* a broken listener must not wedge the rail */
      }
    });
  };

  function controllerFor(agentId: string | null): AutoSpeakController {
    const key = keyOf(agentId);
    let controller = controllers.get(key);
    if (!controller) {
      controller = deps.createController(agentId);
      controllers.set(key, controller);
    }
    return controller;
  }

  function chunkState(item: PendingItem, status: VoiceChunkState['status']): VoiceChunkState | null {
    if (!item.chunk) return null;
    return { ...item.chunk, status };
  }

  async function drain(): Promise<void> {
    if (running) return;
    running = true;
    try {
      while (queue.length > 0) {
        if (cancelled) break;
        const item = queue.shift() as PendingItem;
        emit({
          speaking: true,
          text: item.text,
          turnId: item.turnId,
          agentId: item.agentId,
          chunk: chunkState(item, 'playing'),
        });
        try {
          const controller = controllerFor(item.agentId);
          if (item.prepared && typeof controller.playPrepared === 'function') {
            // Parallel synthesis already started when the chunk was enqueued;
            // play it the instant the previous chunk ends (no synthesis gap).
            const prepared = await item.prepared;
            if (prepared) {
              emit({ audioUrl: prepared.audioUrl });
              await controller.playPrepared(prepared.audioUrl);
            } else {
              await controller.speak(item.text, { forceRecreate: true });
              emit({ audioUrl: controller.getState?.().audioUrl ?? null });
            }
          } else {
            await controller.speak(item.text, { forceRecreate: true });
            emit({ audioUrl: controller.getState?.().audioUrl ?? null });
          }
        } catch (err) {
          // A failed synthesis must not wedge the queue; move on, but leave a
          // trace so a silent "chunks animate but no audio" is diagnosable.
          console.warn('[chat] auto-speak chunk failed', err);
        }
        if (item.chunk) emit({ chunk: chunkState(item, 'done') });
      }
    } finally {
      running = false;
      // Only report idle when nothing is queued behind the current utterance.
      if (queue.length === 0) emit({ ...EMPTY_STATE });
    }
  }

  const stopControllers = (): void => {
    for (const controller of controllers.values()) {
      try {
        void controller.cancel();
      } catch {
        /* best-effort */
      }
    }
  };

  const abortPrepared = (): void => {
    for (const item of queue) {
      try {
        item.prepareAbort?.abort();
      } catch {
        /* ignore */
      }
    }
  };

  return {
    speak(
      text: string,
      agentId: string | null,
      turnId: string | null = null,
      chunk: AutoSpeakChunkRef | null = null,
    ): void {
      const trimmed = String(text || '').trim();
      if (!trimmed) return;
      cancelled = false;
      const key = keyOf(agentId);
      // Same turn still streaming: append the new chunk in order. A different
      // turn (or no turn) replaces this agent's not-yet-started items.
      const sameTurn =
        Boolean(turnId) &&
        queue.some((item) => keyOf(item.agentId) === key && item.turnId === turnId);
      if (!sameTurn) {
        for (let i = queue.length - 1; i >= 0; i -= 1) {
          if (keyOf(queue[i]!.agentId) === key) {
            try {
              queue[i]!.prepareAbort?.abort();
            } catch {
              /* ignore */
            }
            queue.splice(i, 1);
          }
        }
      }
      const item: PendingItem = { text: trimmed, agentId, turnId, chunk };
      // Start synthesising this chunk immediately so it is ready when the
      // previous chunk finishes playing (parallel TTS, default on).
      if (deps.parallel !== false) {
        const controller = controllerFor(agentId);
        if (typeof controller.prepare === 'function') {
          const prepareAbort =
            typeof AbortController !== 'undefined' ? new AbortController() : undefined;
          item.prepareAbort = prepareAbort;
          item.prepared = controller
            .prepare(trimmed, { signal: prepareAbort?.signal })
            .catch(() => null);
        }
      }
      queue.push(item);
      void drain();
    },

    interrupt(): void {
      const policy = normalizeVoiceInterruptPolicy(deps.getInterruptPolicy?.() ?? 'skip_current');
      if (!shouldStopOnSend(policy)) return;
      stopControllers();
      if (shouldClearQueueOnSend(policy)) {
        abortPrepared();
        queue.length = 0;
      }
    },

    cancel(): void {
      cancelled = true;
      abortPrepared();
      queue.length = 0;
      stopControllers();
      emit({ ...EMPTY_STATE });
    },

    reset(): void {
      this.cancel();
      controllers.clear();
    },

    isBusy(): boolean {
      return running || queue.length > 0;
    },

    getState(): AutoSpeakState {
      return state;
    },

    subscribe(listener: AutoSpeakListener): () => void {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
