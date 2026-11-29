import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createSpeakTurnController,
  createVoiceModeState,
  voiceActivityStore,
  type ChatContact,
  type CommandClient,
  type NexusChat,
  type SpeechChunkingConfig,
  type VoiceLayoutMode,
} from '@nexus/chat-core';
import { useVoiceActivity } from '../hooks/useVoiceActivity.js';
import { ThreadView } from './ThreadView.js';
import { VoiceAvatarCanvas, type VoiceAvatarHost } from './VoiceAvatarCanvas.js';
import { CachedAvatarImage } from './CachedAvatarImage.js';
import { IconMic, IconPhone, IconSettings, IconSpeaker } from './icons.js';
import {
  bindCompanionHost,
  type CompanionStateLike,
  playAssistantEmbodiment,
  playSessionRoutine,
  resolveEmbodimentFace,
  unplayedAssistantTurns,
} from './embodiment-playback.js';
import { useCompanionState } from '../hooks/useChatState.js';
import { WakeMicIndicator } from './WakeMicIndicator.js';
import { readWakeWordConfig, type WakeSurfaceStateSnapshot } from './wake-word-chrome.js';
import { useAutoSpeak } from '../hooks/useAutoSpeak.js';
import { spokenTurnKey } from '../chrome/auto-voice.js';
import type { VoiceInterruptPolicy } from '../chrome/voice-interrupt.js';
import {
  createPresenceStore,
  readPresenceFromProfile,
  type ParticipantPresenceV1,
} from '../presence/participant-presence.js';
import { TtsSettingsDialog } from './TtsSettingsDialog.js';

/**
 * Host-supplied app-default TTS fallback for the Speak button / voice mode,
 * used when the agent↔user contact has no TTS model of its own. Kept as an
 * opaque object so the shared layout never hardcodes a provider or model id.
 */
export type SpeakFallback = {
  modelId?: string | null;
  voiceId?: string | null;
  voiceSampleRef?: { bucketId: string; objectKey: string } | null;
  voiceSampleTranscript?: string | null;
};

export type VoiceLayoutProps = {
  chat: NexusChat;
  contact: ChatContact | null;
  turns: import('@nexus/chat-core').ChatTurn[];
  streaming?: boolean;
  collapsed?: boolean;
  client?: CommandClient;
  /**
   * App-default TTS model/voice used when the contact has none, so a speak turn
   * (and the voice-mode pre-flight) can still resolve a model. Authored by the
   * host from its own settings (desktop: `resolveAppDefaultTts`).
   */
  speakFallback?: SpeakFallback | null;
  /**
   * Open the voice/TTS configuration surface. Rendered as a "Set up voice" CTA
   * on the `needs_setup` warning so a missing model is actionable instead of a
   * dead end. Omit to render the warning without the button.
   */
  onOpenVoiceSettings?: () => void;
  /**
   * Auto-voice: speak each new assistant reply as it arrives, without a click.
   * The flag is host-owned (the composer's Auto-voice toggle shares the same
   * persisted store); a host that also renders the composer passes the live
   * value so the two controls never disagree.
   */
  autoVoice?: boolean;
  onToggleAutoVoice?: () => void;
  /**
   * Whether this surface owns the auto-speak rail. A host that also mounts the
   * composer must disable one of the two so a reply is spoken once (and the
   * cross-window speaking events have a single owner). Defaults to true — the
   * companion window has no composer.
   */
  autoSpeak?: boolean;
  /** Show the TTS controls (Speak + Auto voice). `false` hides them entirely. */
  ttsEnabled?: boolean;
  /** Soft-disable auto-voice after this much local inactivity (default 15 min). */
  idleTimeoutMs?: number;
  /** Speech chunking policy (from the app-default reply-voice settings). */
  chunkingConfig?: SpeechChunkingConfig;
  /** Render the 3D VRM avatar. `false` falls back to the profile image. */
  vrmEnabled?: boolean;
  /**
   * Mirror a sibling window's playback: when this surface is not the one playing
   * but the shared store says an agent is speaking, play the store's audio URL
   * muted here and lip-sync the avatar from that same source. The companion
   * window sets this; the main chat does not.
   */
  mirrorPlayback?: boolean;
  /**
   * Conversation this surface is bound to. When set, the surface syncs its
   * auto-voice flag and speaking state through the shared `voiceActivityStore`
   * so the conversation list and every other window stay in sync.
   */
  conversationId?: string | null;
  /** What sending a message does to speech that is still playing or queued. */
  voiceInterruptPolicy?: VoiceInterruptPolicy;
  /** Override slot; when omitted, lazy CompanionCanvas loads for avatar/split. */
  avatarSlot?: React.ReactNode;
  presence?: ParticipantPresenceV1 | null;
  onPlaybackStream?: (
    stream: MediaStream | null,
    ctx: {
      agentId: string;
      conversationId: string | null;
      audioContext?: AudioContext | null;
      source: 'webrtc' | 'tts';
    },
  ) => void;
  onVoiceActive?: (active: boolean) => void;
  view?: 'background' | 'transcript' | 'avatar';
  onView?: (view: 'background' | 'transcript' | 'avatar') => void;
  onVoiceState?: (state: { active: boolean; muted: boolean; status: string; errorMessage: string | null }) => void;
  /**
   * Fired when the speak controller's state changes (phase + spoken text).
   * Lets a host render a speaking indicator / live subtitles and highlight the
   * spoken message without re-deriving it from the turn list. Change-gated.
   */
  onSpeakState?: (state: {
    speaking: boolean;
    text: string | null;
    turnId: string | null;
    phase: import('@nexus/chat-core').SpeakTurnPhase;
  }) => void;
  autoStart?: boolean;
  /**
   * Render the walkable companion scene ({@link CompanionSceneCanvas}) instead of
   * the flat stage, so locomotion (`character_walk` / `approach` / `turn_to`) is
   * visibly meaningful. Desktop-only opt-in (Settings → Companion debug).
   */
  sceneMode?: boolean;
  /** 3D stage theme (dark/light); follows the host palette. */
  theme?: 'dark' | 'light';
  /**
   * Fired whenever the mounted 3D avatar host changes (mount, host-ready, swap,
   * unmount). The desktop binds the character tool pack + debug panels to it.
   */
  onAvatarHost?: (host: VoiceAvatarHost | null) => void;
  /**
   * Which axis the split view uses. `vertical` (default) stacks the avatar above
   * the transcript; `horizontal` puts the chat *beside* the 3D avatar — the
   * desktop DM stage mode. Only affects the `split` layout.
   */
  splitAxis?: 'vertical' | 'horizontal';
  /** Initial layout; `split` by default (matches the portal chat). */
  initialLayout?: VoiceLayoutMode;
  /**
   * Hide the `WakeMicIndicator` chip. The wake engine is owned by a single
   * surface (the desktop main window), so hosts that embed this layout without a
   * wake engine (e.g. the immersive companion window) pass `true` to avoid a
   * misleading "Wake off" chip. Defaults to `false` (indicator shown).
   */
  hideWakeIndicator?: boolean;
  /**
   * Whether this surface may capture the microphone (start/keep a live call).
   * Exactly one surface may own speech-to-text at a time; a host with several
   * windows open (e.g. the desktop's companion windows) passes `false` to a
   * demoted window so it renders its avatar in parallel but never opens a
   * second, competing capture. Defaults to `true` (a normal single surface).
   */
  captureEnabled?: boolean;
};

const presenceStore = createPresenceStore('nexus-chat-react');

export function VoiceLayout({
  chat,
  contact,
  turns,
  streaming,
  collapsed,
  client,
  avatarSlot,
  speakFallback = null,
  onOpenVoiceSettings,
  autoVoice = false,
  onToggleAutoVoice,
  autoSpeak = true,
  ttsEnabled = true,
  idleTimeoutMs,
  chunkingConfig,
  vrmEnabled = true,
  mirrorPlayback = false,
  voiceInterruptPolicy = 'skip_current',
  presence: presenceProp,
  onPlaybackStream,
  onVoiceActive,
  view,
  onView,
  onVoiceState,
  onSpeakState,
  conversationId,
  autoStart,
  sceneMode = false,
  theme,
  onAvatarHost,
  splitAxis = 'vertical',
  initialLayout = 'split',
  hideWakeIndicator = false,
  captureEnabled = true,
}: VoiceLayoutProps) {
  // Per-conversation voice activity from the shared store. When the host does
  // not pass a `conversationId`, the store is bypassed and the surface behaves
  // exactly as before (auto-voice stays a plain prop).
  const voiceActivity = useVoiceActivity(conversationId ?? null);
  const effectiveAutoVoice = conversationId ? voiceActivity.autoVoice : autoVoice;
  /**
   * Toggle auto-voice. When the surface is bound to a conversation the toggle
   * goes through the shared store so every window (chat, companion, list) stays
   * in sync; otherwise it defers to the host's plain prop.
   */
  const handleToggleAutoVoice = useCallback(() => {
    if (conversationId) {
      voiceActivityStore.setAutoVoice(conversationId, !effectiveAutoVoice);
      return;
    }
    onToggleAutoVoice?.();
  }, [conversationId, effectiveAutoVoice, onToggleAutoVoice]);
  const voiceMode = useMemo(
    () => createVoiceModeState({ layout: initialLayout, splitRatio: 0.45 }),
    [initialLayout],
  );
  const [modeState, setModeState] = useState(voiceMode.get());
  /**
   * Fallback view state for hosts that omit `view`/`onView` (e.g. the immersive
   * companion window): the Background/Transcript/Avatar buttons must not become
   * no-ops, and the active highlight must reflect the real pane.
   */
  const [internalView, setInternalView] = useState<'background' | 'transcript' | 'avatar'>(
    initialLayout === 'transcript' ? 'transcript' : 'avatar',
  );
  const dragging = useRef(false);
  const [surface, setSurface] = useState(() => chat.getVoiceSurface());
  const [playbackStream, setPlaybackStream] = useState<MediaStream | null>(null);
  const [audioContext, setAudioContext] = useState<AudioContext | null>(null);

  useEffect(() => voiceMode.subscribe(setModeState), [voiceMode]);
  useEffect(
    () =>
      chat.subscribe(() => {
        setSurface(chat.getVoiceSurface());
      }),
    [chat],
  );

  // Plan Part W2/W3 — idle wake listening ahead of the call. A wake only opens
  // the voice session; it never authenticates or approves anything. The config
  // is opt-in and tolerant of an absent `presence.wakeWord`.
  const [wakeSnapshot, setWakeSnapshot] = useState<WakeSurfaceStateSnapshot | null>(null);
  useEffect(() => {
    if (typeof chat.subscribeWakeState !== 'function') return;
    const unsubscribe = chat.subscribeWakeState(setWakeSnapshot);
    setWakeSnapshot(chat.getWakeState());
    return unsubscribe;
  }, [chat]);

  useEffect(() => {
    if (typeof chat.setWakeSurfaceOpen !== 'function') return;
    chat.setWakeSurfaceOpen(true);
    return () => chat.setWakeSurfaceOpen(false);
  }, [chat]);

  useEffect(() => {
    const agentId = contact?.agentId || contact?.id || null;
    if (typeof chat.setWakeAgentId === 'function') chat.setWakeAgentId(agentId);
  }, [chat, contact?.agentId, contact?.id]);

  const presence =
    presenceProp ||
    (contact ? presenceStore.get(contact.id) || readPresenceFromProfile(contact) : null);

  useEffect(() => {
    if (typeof chat.configureWake !== 'function') return;
    const config = readWakeWordConfig(presence);
    // Install the agent-level config only. The on-device engine is injected by
    // the host (`webview-host.tsx` → `loadWakeEngine` → `createNexusChat`), so we
    // never replace it here (a bare engine here could downgrade a real one to a
    // stub). Absent engine => wake stays `off`/`unavailable`, which is safe.
    chat.configureWake(config ?? null);
  }, [chat, presence?.wakeWord]);

  // Plan Part C1 — embodiment playback state.
  const embodimentHostRef = useRef<import('./VoiceAvatarCanvas.js').VoiceAvatarHost | null>(null);
  const playedAssistantTurns = useRef<Set<string>>(new Set());
  const [voiceHostTick, setVoiceHostTick] = useState(0);
  const embodimentFace = resolveEmbodimentFace(presence);
  /**
   * §P6c — the companion driver, bound once per host. It reacts to a mood
   * *change* rather than to a new turn, which is what makes a silent warm `skip`
   * tick (or an async post-turn appraisal) animate the avatar at all.
   */
  const companionUpdateRef = useRef<((state: CompanionStateLike | null | undefined) => void) | null>(
    null,
  );
  const handleVoiceHostReady = useCallback(
    (next: import('./VoiceAvatarCanvas.js').VoiceAvatarHost | null) => {
      embodimentHostRef.current = next;
      companionUpdateRef.current = next
        ? bindCompanionHost(next, { face: embodimentFace })
        : null;
      setVoiceHostTick((n) => n + 1);
      onAvatarHost?.(next);
    },
    [onAvatarHost, embodimentFace],
  );

  // Play inline tags for each new assistant turn (greeting fires on live).
  useEffect(() => {
    const host = embodimentHostRef.current;
    if (!host) return;
    const pending = unplayedAssistantTurns(turns, playedAssistantTurns.current);
    for (const turn of pending) {
      playAssistantEmbodiment(host, turn.text, { face: embodimentFace, profile: presence?.embodiment });
    }
  }, [turns, voiceHostTick, embodimentFace, presence?.embodiment]);

  // §P6c — drive the companion from the framework-free state. Deliberately NOT
  // gated on `pending.length > 0`: the whole point is that a mood change with no
  // new turn (silent warm skip, async appraisal) still reaches the avatar.
  const companionState = useCompanionState(chat);
  useEffect(() => {
    companionUpdateRef.current?.(companionState);
  }, [companionState, voiceHostTick]);

  // §P6c — tell the store which mood the *profile* would show, so leaving a
  // status motion restores it instead of a hardcoded `neutral`.
  useEffect(() => {
    chat.setCompanionDefaultMood?.(presence?.defaultMood ?? null);
  }, [chat, presence?.defaultMood]);

  // Greeting on session open, farewell on session close.
  const prevLiveRef = useRef(false);
  useEffect(() => {
    const host = embodimentHostRef.current;
    if (!host) return;
    const live = surface.status === 'live' || surface.status === 'connecting';
    if (live && !prevLiveRef.current) {
      playSessionRoutine(host, 'greeting', { face: embodimentFace });
    } else if (!live && prevLiveRef.current) {
      playSessionRoutine(host, 'farewell', { face: embodimentFace });
    }
    prevLiveRef.current = live;
  }, [surface.status, voiceHostTick, embodimentFace]);

  const emitPlayback = useCallback(
    (
      stream: MediaStream | null,
      meta: {
        agentId: string;
        conversationId: string | null;
        audioContext?: AudioContext | null;
        source: 'webrtc' | 'tts';
      },
    ) => {
      setPlaybackStream(stream);
      setAudioContext(meta.audioContext ?? null);
      onPlaybackStream?.(stream, meta);
    },
    [onPlaybackStream],
  );
  /**
   * Latest `emitPlayback` for the long-lived auto-speak queue. The queue is
   * created once (a ref) and caches one controller per agent, so it must not
   * close over a stale `emitPlayback` when the host's callback changes.
   */
  const emitPlaybackRef = useRef(emitPlayback);
  emitPlaybackRef.current = emitPlayback;
  /**
   * The agent this surface is currently bound to. A group room can hold several
   * speaking agents; only the bound agent's stream may drive this avatar's
   * lip-sync, so another agent's TTS never animates the wrong face.
   */
  const boundAgentIdRef = useRef<string>('');
  boundAgentIdRef.current = contact?.agentId || contact?.id || '';

  // WebRTC remote track → lip-sync
  useEffect(() => {
    if (typeof chat.subscribeRemotePlaybackStream !== 'function') return;
    return chat.subscribeRemotePlaybackStream((stream, meta) => {
      emitPlayback(stream, {
        agentId: meta.agentId,
        conversationId: meta.conversationId,
        source: 'webrtc',
      });
    });
  }, [chat, emitPlayback]);

  const [notice, setNotice] = useState<string | null>(null);
  /**
   * Manual "Speak (TTS)" toggle state, mirrored from the long-lived speak
   * controller below. Without this the button was fire-and-forget: a
   * `processing`/`playing`/`error`/`needs_setup` phase produced no visible
   * reaction, so the control looked dead.
   */
  const [speakState, setSpeakState] = useState<import('@nexus/chat-core').SpeakTurnState>({
    phase: 'idle',
    errorMessage: null,
    audioUrl: null,
    workloadId: null,
    text: null,
  });
  const [ttsDialogOpen, setTtsDialogOpen] = useState(false);
  /**
   * The turn currently being spoken. Set when a speak starts (auto or manual)
   * and cleared when the controller leaves playing/processing. Lets the chat
   * highlight the exact message and the companion show its subtitle.
   */
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const speakingTurnRef = useRef<string | null>(null);
  /**
   * One controller for the whole surface, recreated only when the target agent
   * or fallback changes. Re-creating it per click (as before) meant a second
   * click could never cancel/replay the first utterance.
   */
  const speakRef = useRef<import('@nexus/chat-core').SpeakTurnController | null>(null);
  const speakKey = `${contact?.agentId || contact?.id || ''}|${contact?.virtualEmployeeId || ''}|${
    speakFallback?.modelId || ''
  }`;
  useEffect(() => {
    const agentId = contact?.agentId || contact?.id || '';
    if (typeof chat.createSpeakTurn !== 'function') {
      speakRef.current = null;
      return;
    }
    const speak = chat.createSpeakTurn({
      agentId,
      virtualAgentId: contact?.virtualEmployeeId || null,
      fallbackModelId: speakFallback?.modelId ?? null,
      fallbackVoiceId: speakFallback?.voiceId ?? null,
      fallbackVoiceSampleRef: speakFallback?.voiceSampleRef ?? null,
      fallbackVoiceSampleTranscript: speakFallback?.voiceSampleTranscript ?? null,
      onPlaybackStream: (stream, ctx) => {
        emitPlayback(stream, {
          agentId,
          conversationId: chat.getState().conversationId,
          audioContext: ctx,
          source: 'tts',
        });
      },
    });
    speakRef.current = speak;
    const unsubscribe = speak.subscribe(setSpeakState);
    return () => {
      unsubscribe();
      speak.dispose();
      if (speakRef.current === speak) speakRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat, speakKey, emitPlayback]);
  const speakBusy = speakState.phase === 'processing' || speakState.phase === 'playing';
  // Clear the speaking-turn marker as soon as the controller leaves the active
  // phases, so the chat highlight and companion subtitle disappear on stop/done.
  useEffect(() => {
    if (speakState.phase === 'playing' || speakState.phase === 'processing') return;
    if (speakingTurnRef.current !== null) {
      speakingTurnRef.current = null;
      setSpeakingTurnId(null);
    }
  }, [speakState.phase]);
  const latestSpeakTargetRef = useRef<{ agentId: string | null; ve: string | null }>({
    agentId: null,
    ve: null,
  });
  latestSpeakTargetRef.current = {
    agentId: contact?.agentId || contact?.id || null,
    ve: contact?.virtualEmployeeId || null,
  };
  const latestInterruptPolicyRef = useRef<VoiceInterruptPolicy>(voiceInterruptPolicy);
  latestInterruptPolicyRef.current = voiceInterruptPolicy;
  /**
   * Auto-voice: event-driven and streaming-aware. The hook speaks completed
   * sentences as they arrive (not only after the stream finishes), reports the
   * speaking state to the shared store so the conversation list and companion
   * window stay in sync, and cancels playback when auto-voice is turned off.
   */
  const autoSpeakRail = useAutoSpeak({
    conversationId: conversationId ?? null,
    agentId: contact?.agentId || contact?.id || null,
    createController: (agentId) => {
      if (typeof chat.createSpeakTurn !== 'function') {
        return { speak: async () => undefined, cancel: () => undefined };
      }
      const target = latestSpeakTargetRef.current;
      return chat.createSpeakTurn({
        agentId,
        virtualAgentId: target?.ve ?? null,
        fallbackModelId: speakFallback?.modelId ?? null,
        fallbackVoiceId: speakFallback?.voiceId ?? null,
        fallbackVoiceSampleRef: speakFallback?.voiceSampleRef ?? null,
        fallbackVoiceSampleTranscript: speakFallback?.voiceSampleTranscript ?? null,
        // Auto-spoken replies must drive the avatar's lip-sync too — the
        // manual Speak button already did, but the auto-voice path did not.
        // Scope to the bound agent so a second agent's stream cannot animate
        // this avatar.
        onPlaybackStream: (stream, ctx) => {
          const bound = boundAgentIdRef.current;
          // Drop BOTH start and stop events from a non-bound agent: a foreign
          // agent's stop must not clear this avatar's lip-sync.
          if (bound && agentId && agentId !== bound) return;
          emitPlaybackRef.current(stream, {
            agentId: agentId ?? bound,
            conversationId: chat.getState().conversationId,
            audioContext: ctx,
            source: 'tts',
          });
        },
      });
    },
    getInterruptPolicy: () => latestInterruptPolicyRef.current,
    turns,
    streaming: Boolean(streaming),
    autoVoice: effectiveAutoVoice,
    enabled: autoSpeak,
    idleTimeoutMs,
    chunkingConfig,
  });
  // A user send barges in on speech per the policy. Detect the newest user turn
  // (keyed by turn id) so a new *assistant* reply never triggers an interrupt.
  const lastUserTurnRef = useRef<string | null>(null);
  useEffect(() => {
    const lastUser = [...turns].reverse().find((t) => t.role === 'user');
    const key = lastUser ? spokenTurnKey({ ...lastUser, role: 'user' }) : null;
    if (key && key !== lastUserTurnRef.current) {
      const hadPrevious = lastUserTurnRef.current !== null;
      lastUserTurnRef.current = key;
      if (hadPrevious) autoSpeakRail.interrupt();
    }
  }, [turns, autoSpeakRail]);

  const startCall = useCallback(async () => {
    if (!captureEnabled) {
      setNotice('Another window owns the microphone right now. Say its wake word or focus it, then try again.');
      return;
    }
    if (!contact || (contact.type !== 'agent' && contact.type !== 'asset_agent')) {
      setNotice('Open an agent conversation before starting a call.');
      return;
    }
    setNotice(null);
    const agentId = contact.agentId || contact.id;
    const conversationId = chat.getState().conversationId;
    onVoiceActive?.(true);
    voiceMode.set({ active: true });
    try {
      await chat.startBrowserCall({
        agentId,
        conversationId,
        virtualAgentId: contact.virtualEmployeeId || null,
      });
      // Remote stream arrives via subscribeRemotePlaybackStream / ontrack.
      const existing =
        typeof chat.getRemotePlaybackStream === 'function' ? chat.getRemotePlaybackStream() : null;
      if (existing) {
        emitPlayback(existing, { agentId, conversationId, source: 'webrtc' });
      }
    } catch {
      setNotice('The call could not start. Speaking the last reply instead.');
      onVoiceActive?.(false);
      voiceMode.set({ active: false });
      const lastAssistant = [...turns].reverse().find((t) => t.role === 'assistant' && t.text?.trim());
      const text =
        lastAssistant?.text?.trim() ||
        `Hello${contact.name ? `, I'm ${contact.name}` : ''}. Voice call is unavailable; using text-to-speech.`;
      if (typeof chat.createSpeakTurn === 'function') {
        const speak = chat.createSpeakTurn({
          agentId,
          virtualAgentId: contact.virtualEmployeeId || null,
          onPlaybackStream: (stream, ctx) => {
            emitPlayback(stream, {
              agentId,
              conversationId,
              audioContext: ctx,
              source: 'tts',
            });
            onVoiceActive?.(Boolean(stream));
            voiceMode.set({ active: Boolean(stream) });
          },
        });
        void speak.speak(text);
      } else if (client) {
        const speak = createSpeakTurnController({
          client,
          agentId,
          virtualAgentId: contact.virtualEmployeeId || null,
          onPlaybackStream: (stream, ctx) => {
            emitPlayback(stream, {
              agentId,
              conversationId,
              audioContext: ctx,
              source: 'tts',
            });
          },
        });
        void speak.speak(text);
      }
    }
  }, [chat, client, contact, emitPlayback, onVoiceActive, turns, voiceMode, captureEnabled]);

  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    // A surface that does not own capture must never auto-open a competing mic.
    if (!captureEnabled) return;
    autoStarted.current = true;
    void startCall();
  }, [autoStart, startCall, captureEnabled]);

  // Losing capture ownership demotes this surface to display-only: end any live
  // call so the newly-elected owner is the single microphone.
  useEffect(() => {
    if (captureEnabled) return;
    const callSid = surface.callSid;
    if (!callSid) return;
    const agentId = contact?.agentId || contact?.id || '';
    if (!agentId) return;
    void chat.endCall({ agentId, callSid });
  }, [captureEnabled, chat, contact?.agentId, contact?.id, surface.callSid]);

  useEffect(() => {
    const onMsg = (event: MessageEvent) => {
      const data = event.data as { type?: string; action?: string } | null;
      if (!data || data.type !== 'voiceCommand') return;
      if (data.action === 'mute') chat.toggleMute();
      if (data.action === 'expand') onView?.('transcript');
      if (data.action === 'hangup') {
        const agentId = contact?.agentId || contact?.id || '';
        if (surface.callSid) void chat.endCall({ agentId, callSid: surface.callSid });
        onVoiceActive?.(false);
        onView?.('background');
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [chat, contact, onView, onVoiceActive, surface.callSid]);

  // Report voice state to the host. The callbacks are held in refs (not effect
  // deps) because hosts commonly pass inline arrows — `onVoiceState={(s) =>
  // setVoiceStatus(s)}`. Depending on their identity would re-run this effect on
  // every render, and a host that stores the payload in state (a fresh object
  // literal every time, so React never bails out) would re-render forever
  // ("Maximum update depth exceeded"). Emission is also change-gated: the
  // callback is a change notification, not a per-render heartbeat, so a host can
  // set state from it without risking a feedback loop.
  const onVoiceStateRef = useRef(onVoiceState);
  onVoiceStateRef.current = onVoiceState;
  const onVoiceActiveRef = useRef(onVoiceActive);
  onVoiceActiveRef.current = onVoiceActive;
  const lastVoiceReport = useRef<string | null>(null);

  useEffect(() => {
    const live = surface.status === 'live' || surface.status === 'connecting';
    const errorMessage = notice || surface.errorMessage || null;
    const muted = Boolean(surface.muted);
    const signature = `${live}|${muted}|${surface.status}|${errorMessage ?? ''}`;
    if (signature !== lastVoiceReport.current) {
      lastVoiceReport.current = signature;
      onVoiceStateRef.current?.({ active: live, muted, status: surface.status, errorMessage });
      onVoiceActiveRef.current?.(live);
    }
    const current = voiceMode.get();
    if (current.active !== live) {
      voiceMode.set({ active: live });
    }
  }, [notice, surface.errorMessage, surface.muted, surface.status, voiceMode]);

  // Report the speaking state to the host. Combines the manual Speak button's
  // controller with the auto-voice queue so a host (companion window) sees one
  // speaking indicator regardless of which rail started the utterance. Same
  // change-gated, ref-based pattern as `onVoiceState` so a host can set state
  // from it without a render loop.
  const onSpeakStateRef = useRef(onSpeakState);
  onSpeakStateRef.current = onSpeakState;
  const lastSpeakReport = useRef<string | null>(null);
  const manualSpeaking = speakState.phase === 'playing' || speakState.phase === 'processing';
  const speaking = manualSpeaking || autoSpeakRail.speaking;
  const speakingText = manualSpeaking ? speakState.text : autoSpeakRail.speakingText;
  const speakingTurn = manualSpeaking ? speakingTurnId : autoSpeakRail.speakingTurnId;
  const speakingPhase: import('@nexus/chat-core').SpeakTurnPhase = manualSpeaking
    ? speakState.phase
    : autoSpeakRail.speaking
      ? 'playing'
      : 'idle';
  // A sibling window (the main chat) may be the one playing. Mirror its audio
  // muted here so the avatar lip-syncs to the same source the user hears.
  useEffect(() => {
    if (!mirrorPlayback || !conversationId) return;
    if (speaking) return; // this surface owns playback
    const url = voiceActivity.audioUrl;
    if (!url) return;
    let cancelled = false;
    let audio: HTMLAudioElement | null = null;
    let ctx: AudioContext | null = null;
    void (async () => {
      try {
        const g = globalThis as unknown as {
          AudioContext?: typeof AudioContext;
          webkitAudioContext?: typeof AudioContext;
        };
        const Ctor = g.AudioContext ?? g.webkitAudioContext;
        if (!Ctor) return;
        ctx = new Ctor();
        audio = new Audio(url);
        audio.muted = true;
        const src = ctx.createMediaElementSource(audio);
        const dest = ctx.createMediaStreamDestination();
        src.connect(dest);
        src.connect(ctx.destination);
        await audio.play();
        if (cancelled) return;
        setPlaybackStream(dest.stream);
        setAudioContext(ctx);
      } catch {
        /* autoplay / worklet failure */
      }
    })();
    return () => {
      cancelled = true;
      try {
        audio?.pause();
      } catch {
        /* ignore */
      }
      try {
        void ctx?.close();
      } catch {
        /* ignore */
      }
      setPlaybackStream(null);
      setAudioContext(null);
    };
  }, [mirrorPlayback, conversationId, speaking, voiceActivity.audioUrl]);
  useEffect(() => {
    const signature = `${speaking}|${speakingPhase}|${speakingText ?? ''}|${speakingTurn ?? ''}`;
    if (signature === lastSpeakReport.current) return;
    lastSpeakReport.current = signature;
    onSpeakStateRef.current?.({
      speaking,
      text: speakingText,
      turnId: speakingTurn,
      phase: speakingPhase,
    });
    // Mirror the speaking state into the shared store so the conversation list
    // and every other window can show a live mic without polling the surface.
    // The auto rail reports itself through `useAutoSpeak`; this surface only
    // reports the manual Speak button, so the two rails cannot clear each other.
    if (conversationId) {
      if (manualSpeaking && speakingTurn) {
        voiceActivityStore.speakingStart(conversationId, speakingTurn, speakState.text ?? '', {
          agentId: boundAgentIdRef.current || null,
          source: 'manual',
        });
      } else if (!manualSpeaking) {
        voiceActivityStore.speakingEnd(conversationId, { source: 'manual' });
      }
    }
  }, [speaking, speakingPhase, speakingText, speakingTurn, conversationId, manualSpeaking, speakState.text]);

  // React to a cancel request from another window (or the conversation list).
  // The auto-voice queue cancels itself via the hook; this only stops the
  // manual Speak button's controller.
  useEffect(() => {
    if (!conversationId) return;
    const unsubscribe = voiceActivityStore.subscribe((event) => {
      if (event.type !== 'cancel-speech' || event.conversationId !== conversationId) return;
      void speakRef.current?.cancel();
    });
    return unsubscribe;
  }, [conversationId]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      const pct =
        splitAxis === 'horizontal'
          ? Math.min(75, Math.max(25, (e.clientX / window.innerWidth) * 100))
          : Math.min(75, Math.max(25, (e.clientY / window.innerHeight) * 100));
      voiceMode.set({ splitRatio: pct / 100, layout: 'split' });
    };
    const onUp = () => {
      dragging.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [voiceMode, splitAxis]);

  const setLayout = (layout: VoiceLayoutMode) => voiceMode.set({ layout });

  // The host `view` wins when provided; otherwise the internal fallback drives
  // both the rendered pane and the button highlight.
  const activeView = view ?? internalView;
  const handleView = (next: 'background' | 'transcript' | 'avatar') => {
    setInternalView(next);
    onView?.(next);
    if (next === 'transcript') setLayout('transcript');
    else if (next === 'avatar') setLayout('avatar');
    // 'background' keeps the host's own layout decision; for a bare host it
    // behaves like 'avatar' so the stage stays visible rather than vanishing.
    else if (!onView) setLayout('avatar');
  };

  const showAvatar = modeState.layout === 'avatar' || modeState.layout === 'split';

  const avatarPane = (
    <div className="nexus-chat__voice-avatar" style={{ flex: 1, minHeight: 0 }}>
      {avatarSlot ||
        (vrmEnabled && showAvatar ? (
          <VoiceAvatarCanvas
            presence={presence}
            playbackStream={playbackStream}
            audioContext={audioContext}
            sceneMode={sceneMode}
            theme={theme}
            onHostReady={handleVoiceHostReady}
          />
        ) : contact?.avatarUrl ? (
          <CachedAvatarImage
            src={contact.avatarUrl}
            alt=""
            // The avatar-only stage forces `width/height: 100%` on its child;
            // `contain` keeps the picture's aspect ratio on resize.
            style={{ maxHeight: '100%', width: '100%', height: '100%', objectFit: 'contain', borderRadius: 12 }}
            fallback="🎙️"
          />
        ) : (
          '🎙️'
        ))}
    </div>
  );

  // A call counts as reachable when its surface is connecting or up; Mute/Pause
  // only ever act on a live session, so they must not pretend to work otherwise.
  const callLive =
    surface.status === 'live' || surface.status === 'paused' || surface.status === 'connecting';
  const lastAssistantTurn = [...turns].reverse().find((t) => t.role === 'assistant' && t.text?.trim());
  const canSpeakManager = typeof chat.createSpeakTurn === 'function';
  const canSpeak = Boolean(lastAssistantTurn?.text) && canSpeakManager;

  /**
   * `needs_setup` is the one phase the user can act on, so it is rendered as a
   * prominent warning card with a route to the voice config instead of the dim
   * status line (which is why a missing TTS model used to look like a dead
   * button). `error` also gets visible elevation.
   */
  const speakWarning =
    speakState.phase === 'needs_setup'
      ? {
          message: speakState.errorMessage || 'Set up a voice (TTS) model to speak replies.',
          cta: onOpenVoiceSettings ? ('setup' as const) : null,
        }
      : speakState.phase === 'error'
        ? { message: speakState.errorMessage || 'Voice playback failed.', cta: null }
        : null;
  const statusLine = (
    <div
      className={`nexus-chat__voice-status${speakWarning ? ' is-warning' : ''}`}
      style={{ fontSize: 12, color: 'var(--nx-chat-muted)', marginTop: 8 }}
    >
      {speakWarning ? (
        <>
          <span>{speakWarning.message}</span>
          {speakWarning.cta === 'setup' ? (
            <button
              type="button"
              className="nexus-chat__icon-btn nexus-chat__icon-btn--label"
              style={{ marginLeft: 8 }}
              onClick={() => onOpenVoiceSettings?.()}
            >
              Set up voice
            </button>
          ) : null}
        </>
      ) : (
        notice || surface.errorMessage || `Status: ${surface.status}`
      )}
    </div>
  );

  /*
   * One tight row of compact, icon-first controls.
   *
   * The buttons reuse the composer's `nexus-chat__icon-btn` primitives (30px,
   * 12px text, 8px radius, `.is-on` accent) instead of the chunky
   * `nexus-chat__btn` (36px tall, 8/12 padding) they used to render, so the
   * voice chrome matches the rest of the chat. View toggles are text pills (the
   * bundled icon set has no background/transcript/avatar glyph); the call
   * controls lead with their icon. Labels are unchanged, so the visible copy
   * and the `aria-label`/`title`/`textContent` contract still hold.
   */
  const controls = (
    <div className="nexus-chat__voice-bar" role="group" aria-label="Voice controls">
      {!hideWakeIndicator && wakeSnapshot ? (
        <WakeMicIndicator
          snapshot={wakeSnapshot}
          onOptIn={() => {
            void chat.optInWake?.();
          }}
          onOptOut={() => chat.optOutWake?.()}
        />
      ) : null}
      {(
        [
          ['background', 'Background'],
          ['transcript', 'Transcript'],
          ['avatar', 'Avatar'],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          className={`nexus-chat__icon-btn nexus-chat__icon-btn--text${activeView === id ? ' is-on' : ''}`}
          aria-pressed={activeView === id}
          title={label}
          onClick={() => handleView(id)}
        >
          {label}
        </button>
      ))}
      <button
        type="button"
        className="nexus-chat__icon-btn nexus-chat__icon-btn--label nexus-chat__voice-btn--primary"
        disabled={surface.status === 'live' || surface.status === 'connecting'}
        title={
          captureEnabled
            ? undefined
            : 'Another window owns the microphone. Focus it (or say its wake word) to take over.'
        }
        onClick={() => void startCall()}
      >
        <IconPhone />
        <span className="nexus-chat__icon-btn-label">
          {surface.status === 'live'
            ? 'Connected'
            : surface.status === 'connecting'
              ? 'Calling…'
              : 'Start call'}
        </span>
      </button>
      {/* A real toggle over the long-lived controller: it reflects the live
          phase (Preparing… / Stop / Replay) and never silently no-ops. Still
          `aria-disabled` (not native `disabled`) so a click explains why nothing
          can be spoken yet. */}
      {ttsEnabled ? (
      <button
        type="button"
        className={`nexus-chat__icon-btn nexus-chat__icon-btn--label${
          speakState.phase === 'playing' ? ' is-on' : ''
        }`}
        aria-disabled={!canSpeak && !speakBusy}
        aria-pressed={speakState.phase === 'playing'}
        title={
          speakBusy
            ? 'Stop speaking'
            : speakState.phase === 'done'
              ? 'Replay last reply'
              : 'Speak (TTS)'
        }
        onClick={() => {
          const speak = speakRef.current;
          if (speakBusy) {
            void speak?.cancel();
            setNotice(null);
            return;
          }
          if (!lastAssistantTurn?.text || !speak) {
            setNotice(
              canSpeakManager
                ? 'Nothing to speak yet — send or receive a reply first.'
                : 'Text-to-speech is unavailable in this build.',
            );
            return;
          }
          setNotice(null);
          speakingTurnRef.current = lastAssistantTurn.id;
          setSpeakingTurnId(lastAssistantTurn.id);
          void speak.speak(lastAssistantTurn.text);
        }}
      >
        <IconSpeaker />
        <span className="nexus-chat__icon-btn-label">
          {speakState.phase === 'playing'
            ? 'Stop'
            : speakState.phase === 'processing'
              ? 'Preparing…'
              : speakState.phase === 'done'
                ? 'Replay'
                : 'Speak (TTS)'}
        </span>
      </button>
      ) : null}
      {/*
        Auto-voice: a persistent toggle over the same store the composer uses, so
        a reply is spoken on arrival without a click. It turns the *speak*
        behaviour on; the manual button above stays available for one-offs.
      */}
      {ttsEnabled ? (
      <button
        type="button"
        className={`nexus-chat__icon-btn nexus-chat__icon-btn--label nexus-chat__icon-btn--auto-voice${effectiveAutoVoice ? ' is-on' : ''}${autoSpeakRail.speaking ? ' is-speaking' : ''}${effectiveAutoVoice && autoSpeakRail.standby ? ' is-standby' : ''}`}
        aria-pressed={effectiveAutoVoice}
        title={effectiveAutoVoice ? 'Auto voice: on' : 'Auto voice: off'}
        onClick={() => {
          // Turning auto-voice off must stop whatever is playing right now.
          if (effectiveAutoVoice) autoSpeakRail.cancel();
          handleToggleAutoVoice();
        }}
      >
        <IconSpeaker />
        <span className="nexus-chat__icon-btn-label">Auto voice</span>
      </button>
      ) : null}
      {ttsEnabled ? (
        <button
          type="button"
          className="nexus-chat__icon-btn"
          aria-label="Voice settings"
          title="Voice settings"
          onClick={() => setTtsDialogOpen(true)}
        >
          <IconSettings />
        </button>
      ) : null}
      {/*
        Mute/Pause use `aria-disabled` rather than the native `disabled`
        attribute: a native-disabled button swallows the click, so the user gets
        no explanation. Keeping it focusable lets the handler say *why* nothing
        happened (no silent no-op) while the styling/semantics still read as
        disabled — and they keep working exactly as today once a call is live.
        `aria-pressed` mirrors the active mute/pause state (the portal's
        `RealtimeCallPanel` does the same) and drives the `.is-on` highlight.
      */}
      <button
        type="button"
        className={`nexus-chat__icon-btn nexus-chat__icon-btn--label${surface.muted ? ' is-on' : ''}`}
        aria-disabled={!callLive}
        aria-pressed={Boolean(surface.muted)}
        title={surface.muted ? 'Unmute' : 'Mute'}
        onClick={() => {
          if (!callLive) {
            setNotice('No live call to mute.');
            return;
          }
          setNotice(null);
          chat.toggleMute();
        }}
      >
        <IconMic />
        <span className="nexus-chat__icon-btn-label">{surface.muted ? 'Unmute' : 'Mute'}</span>
      </button>
      <button
        type="button"
        className={`nexus-chat__icon-btn nexus-chat__icon-btn--text${surface.paused ? ' is-on' : ''}`}
        aria-disabled={!callLive}
        aria-pressed={Boolean(surface.paused)}
        title={surface.paused ? 'Resume' : 'Pause'}
        onClick={() => {
          if (!callLive) {
            setNotice('No live call to pause.');
            return;
          }
          setNotice(null);
          chat.pauseOrResumeCall();
        }}
      >
        {surface.paused ? 'Resume' : 'Pause'}
      </button>
      {surface.callSid ? (
        <button
          type="button"
          className="nexus-chat__icon-btn nexus-chat__icon-btn--text"
          title="End call"
          onClick={() =>
            void chat.endCall({ agentId: contact?.agentId || contact?.id || '', callSid: surface.callSid! })
          }
        >
          End
        </button>
      ) : null}
      <TtsSettingsDialog
        open={ttsDialogOpen}
        onClose={() => setTtsDialogOpen(false)}
        client={client ?? null}
        agentId={contact?.agentId || contact?.id || null}
        virtualAgentId={contact?.virtualEmployeeId ?? null}
        agentName={contact?.name ?? null}
        fallbackModelId={speakFallback?.modelId ?? null}
        fallbackVoiceId={speakFallback?.voiceId ?? null}
        fallbackVoiceSampleRef={speakFallback?.voiceSampleRef ?? null}
        fallbackVoiceSampleTranscript={speakFallback?.voiceSampleTranscript ?? null}
      />
    </div>
  );

  if (collapsed) {
    return (
      <div className="nexus-chat__header" style={{ flexWrap: 'wrap' }}>
        <span>Voice · {surface.status}</span>
        {showAvatar ? (
          <div style={{ width: '100%', height: 160 }}>{avatarPane}</div>
        ) : null}
        {controls}
      </div>
    );
  }

  // Live subtitle strip: the text currently being spoken, shown over the avatar
  // so the companion window has a readable transcript without opening the chat.
  // Prefer this surface's own queue, then fall back to the shared store's current
  // chunk — the main window may be the one playing, and the companion must still
  // subtitle the chunk it is hearing.
  const subtitleText = speakingText ?? voiceActivity.text;
  const subtitleSpeaking = speaking || voiceActivity.speaking;
  const subtitle =
    subtitleSpeaking && subtitleText ? (
      <div className="nexus-chat__voice-subtitle" aria-live="polite">
        {subtitleText}
      </div>
    ) : null;
  const threadProps = {
    speakingTurnId: speakingTurn,
    autoVoice: effectiveAutoVoice,
    onCancelSpeak: () => {
      void speakRef.current?.cancel();
      autoSpeakRail.cancel();
    },
    onToggleAutoVoice: handleToggleAutoVoice,
    onOpenVoiceSettings,
  };

  if (modeState.layout === 'avatar') {
    return (
      <div className="nexus-chat__voice nexus-chat__voice--avatar-only">
        <div className="nexus-chat__voice-pane" style={{ position: 'relative' }}>
          {avatarPane}
          {subtitle}
          {controls}
          {statusLine}
        </div>
      </div>
    );
  }

  if (modeState.layout === 'transcript') {
    return (
      <div className="nexus-chat__voice nexus-chat__voice--transcript-only">
        <div className="nexus-chat__voice-pane">
          {controls}
          <ThreadView turns={turns} streaming={streaming} empty="Transcript will appear here." {...threadProps} />
        </div>
      </div>
    );
  }

  const splitPct = Math.round(modeState.splitRatio * 100);

  return (
    <div
      className={`nexus-chat__voice${splitAxis === 'horizontal' ? ' nexus-chat__voice--hsplit' : ''}`}
      style={{ ['--nx-voice-split' as string]: `${splitPct}%` }}
    >
      <div className="nexus-chat__voice-pane" style={{ position: 'relative' }}>
        {avatarPane}
        {subtitle}
        {controls}
        {statusLine}
      </div>
      <div
        className="nexus-chat__voice-handle"
        onMouseDown={() => {
          dragging.current = true;
        }}
        aria-hidden
      />
      <div className="nexus-chat__voice-pane">
        <ThreadView turns={turns} streaming={streaming} empty="Transcript will appear here." {...threadProps} />
      </div>
    </div>
  );
}
