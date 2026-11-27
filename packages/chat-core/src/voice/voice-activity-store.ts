/**
 * Per-conversation voice activity store.
 *
 * TTS / auto-voice is an OPTIONAL client feature: a client that never enables
 * it simply never emits events, and every consumer degrades to "no voice".
 * The store is the single source of truth for
 *
 *   - whether auto-voice is enabled for a conversation (persisted, per
 *     conversation, so switching threads does not leak the flag),
 *   - whether an agent is currently speaking in that conversation, which agent
 *     it is, and which rail started it (`auto` / `manual` / `call`), and
 *   - the chunk currently being played (for subtitles and text highlighting).
 *
 * It is event-based and transport-agnostic: in-process subscribers get every
 * event synchronously, and when a `BroadcastChannel` exists (browser/Electron)
 * events are mirrored to sibling windows so a toggle or a speaking state in one
 * window is reflected in every other window without a reload. React Native has
 * no `BroadcastChannel`, so the store degrades to in-process only — the host can
 * bridge events over its own rails if it needs cross-window sync there.
 *
 * The store never touches audio itself. It only records intent and activity;
 * the surface that owns the speak controller reacts to `cancel-speech` and
 * reports `speaking-start` / `speaking-end` / `chunk-progress`.
 */

/** Which rail started the current utterance. */
export type VoiceActivitySource = 'auto' | 'manual' | 'call';

/** Progress of one TTS chunk within the current utterance. */
export type VoiceChunkState = {
  /** Zero-based chunk index. */
  index: number;
  /** Total chunks known so far (grows while the reply streams). */
  total: number;
  /** Character range in the turn text (for highlighting). */
  from: number;
  to: number;
  /** queued → ready (synthesised) → playing → done. */
  status: 'queued' | 'ready' | 'playing' | 'done';
};

export type VoiceActivityState = {
  conversationId: string;
  /** Auto-voice enabled for this conversation. */
  autoVoice: boolean;
  /** An agent is speaking in this conversation right now. */
  speaking: boolean;
  /** Which rail owns the current utterance (null when idle). */
  source: VoiceActivitySource | null;
  /** The agent speaking (null when idle / unknown). */
  agentId: string | null;
  /** Turn being spoken (for highlighting the chat bubble). */
  turnId: string | null;
  /** Utterance being spoken (for subtitles / list previews). */
  text: string | null;
  /**
   * Audio URL currently playing. A sibling window (the companion) plays it muted
   * and lip-syncs its avatar from the same source, so the mouth matches the
   * audio the user actually hears.
   */
  audioUrl: string | null;
  /** The chunk currently being played (null when idle / not chunked). */
  chunk: VoiceChunkState | null;
};

export type VoiceActivityEvent =
  | { type: 'auto-voice-toggle'; conversationId: string; enabled: boolean }
  | {
      type: 'speaking-start';
      conversationId: string;
      turnId: string;
      text: string;
      agentId?: string | null;
      source?: VoiceActivitySource;
      chunk?: VoiceChunkState | null;
      audioUrl?: string | null;
    }
  | { type: 'speaking-end'; conversationId: string; source?: VoiceActivitySource }
  | {
      type: 'chunk-progress';
      conversationId: string;
      chunk: VoiceChunkState | null;
      audioUrl?: string | null;
    }
  | { type: 'cancel-speech'; conversationId: string; source?: VoiceActivitySource };

export type VoiceActivityListener = (event: VoiceActivityEvent) => void;

const CHANNEL_NAME = 'anx-voice-activity';
const STORAGE_PREFIX = 'anx-voice-auto:';
/** Persisted "already spoken" fingerprints (content key → expiry epoch ms). */
const SPOKEN_KEY = 'anx-voice-spoken-v1';
/** Persisted user turns this client sent (content key → expiry epoch ms). */
const LOCAL_USER_KEY = 'anx-voice-local-user-v1';
/** Persisted last local chat activity (epoch ms), for the idle standby rail. */
const LAST_ACTIVITY_KEY = 'anx-voice-last-activity-v1';
/** How long a spoken/local-turn fingerprint is remembered. */
export const VOICE_MEMORY_TTL_MS = 24 * 60 * 60 * 1000;

/** Stable content fingerprint (djb2) so a reload under a fresh id still matches. */
export function hashContent(text: string): string {
  const trimmed = String(text || '').trim();
  let hash = 5381;
  for (let i = 0; i < trimmed.length; i += 1) {
    hash = ((hash << 5) + hash + trimmed.charCodeAt(i)) | 0;
  }
  return `${trimmed.length}:${hash}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode / quota — in-memory value still applies */
  }
}

function emptyState(conversationId: string): VoiceActivityState {
  return {
    conversationId,
    autoVoice: false,
    speaking: false,
    source: null,
    agentId: null,
    turnId: null,
    text: null,
    audioUrl: null,
    chunk: null,
  };
}

function readPersistedAutoVoice(conversationId: string): boolean {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${conversationId}`) === '1';
  } catch {
    return false;
  }
}

function writePersistedAutoVoice(conversationId: string, enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(`${STORAGE_PREFIX}${conversationId}`, '1');
    else localStorage.removeItem(`${STORAGE_PREFIX}${conversationId}`);
  } catch {
    /* private mode / storage disabled — in-memory value still applies */
  }
}

export class VoiceActivityStore {
  private listeners = new Set<VoiceActivityListener>();
  private states = new Map<string, VoiceActivityState>();
  /** `conversationId:contentKey` → expiry epoch ms of utterances already spoken. */
  private spoken = new Map<string, number>();
  /** `conversationId:contentKey` → expiry epoch ms of user turns sent here. */
  private localUserTurns = new Map<string, number>();
  /** Last local chat activity (epoch ms), for the idle standby rail. */
  private lastLocalActivityAt: number | null = null;
  private channel: BroadcastChannel | null = null;
  /** `storage`-event fallback for cross-window sync (see constructor). */
  private storageListener: ((event: StorageEvent) => void) | null = null;

  constructor() {
    this.spoken = new Map(Object.entries(readJson<Record<string, number>>(SPOKEN_KEY, {})));
    this.localUserTurns = new Map(
      Object.entries(readJson<Record<string, number>>(LOCAL_USER_KEY, {})),
    );
    const lastActivity = readJson<number | null>(LAST_ACTIVITY_KEY, null);
    this.lastLocalActivityAt = typeof lastActivity === 'number' ? lastActivity : null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (event: MessageEvent) => {
          const data = event.data as VoiceActivityEvent | null;
          if (data && typeof data.type === 'string' && typeof data.conversationId === 'string') {
            this.apply(data, false);
          }
        };
      } catch {
        this.channel = null;
      }
    }
    // `BroadcastChannel` is the primary cross-window rail, but it is not always
    // available (older runtimes, a sandboxed/partitioned renderer, a channel that
    // failed to construct). The persisted auto-voice flag is written to
    // `localStorage`, and the `storage` event fires in every *other* window of
    // the same origin — so a toggle in the chat is still reflected in an open
    // companion (and vice versa) even when the channel is missing. Applying it
    // without re-broadcasting keeps the two rails from looping.
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const listener = (event: StorageEvent) => {
        if (!event.key || !event.key.startsWith(STORAGE_PREFIX)) return;
        const conversationId = event.key.slice(STORAGE_PREFIX.length);
        if (!conversationId) return;
        this.apply(
          { type: 'auto-voice-toggle', conversationId, enabled: event.newValue === '1' },
          false,
        );
      };
      window.addEventListener('storage', listener);
      this.storageListener = listener;
    }
  }

  /** Subscribe to every event. Returns an unsubscribe function. */
  subscribe(listener: VoiceActivityListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Current state for a conversation (auto-voice read lazily from storage). */
  getState(conversationId: string): VoiceActivityState {
    const existing = this.states.get(conversationId);
    if (existing) return existing;
    const state: VoiceActivityState = {
      ...emptyState(conversationId),
      autoVoice: readPersistedAutoVoice(conversationId),
    };
    this.states.set(conversationId, state);
    return state;
  }

  /** Emit an event locally and mirror it to sibling windows when possible. */
  emit(event: VoiceActivityEvent): void {
    this.apply(event, true);
  }

  /** Toggle auto-voice for a conversation. */
  setAutoVoice(conversationId: string, enabled: boolean): void {
    this.emit({ type: 'auto-voice-toggle', conversationId, enabled });
  }

  /** Report that an agent started speaking. */
  speakingStart(
    conversationId: string,
    turnId: string,
    text: string,
    opts: {
      agentId?: string | null;
      source?: VoiceActivitySource;
      chunk?: VoiceChunkState | null;
      audioUrl?: string | null;
    } = {},
  ): void {
    this.emit({
      type: 'speaking-start',
      conversationId,
      turnId,
      text,
      agentId: opts.agentId ?? null,
      source: opts.source ?? 'auto',
      chunk: opts.chunk ?? null,
      audioUrl: opts.audioUrl ?? null,
    });
  }

  /**
   * Report that speaking stopped. When `source` is supplied, a stop from a rail
   * that does not own the current utterance is ignored, so the auto rail ending
   * cannot clear a manual utterance (and vice versa).
   */
  speakingEnd(conversationId: string, opts: { source?: VoiceActivitySource } = {}): void {
    this.emit({ type: 'speaking-end', conversationId, source: opts.source });
  }

  /** Report the chunk currently being played (or null when none). */
  chunkProgress(
    conversationId: string,
    chunk: VoiceChunkState | null,
    audioUrl?: string | null,
  ): void {
    this.emit({ type: 'chunk-progress', conversationId, chunk, audioUrl });
  }

  /** Ask the owning surface to cancel playback. */
  cancelSpeech(conversationId: string, opts: { source?: VoiceActivitySource } = {}): void {
    this.emit({ type: 'cancel-speech', conversationId, source: opts.source });
  }

  /**
   * Whether this exact utterance was already spoken in the conversation.
   *
   * A history reload can hand the same reply back under a fresh turn id, so an
   * id-only guard would replay it. The content fingerprint lets the guard
   * survive id churn, and the fingerprint is persisted (expiring) so a reload or
   * a second window does not replay either.
   */
  isSpoken(conversationId: string, contentKey: string): boolean {
    const key = `${conversationId}:${contentKey}`;
    const inMemory = this.spoken.get(key);
    // A sibling window may have marked it; fall back to the persisted map.
    const expiresAt = inMemory ?? readJson<Record<string, number>>(SPOKEN_KEY, {})[key];
    if (expiresAt == null) return false;
    if (expiresAt <= Date.now()) {
      this.spoken.delete(key);
      return false;
    }
    if (inMemory == null) this.spoken.set(key, expiresAt);
    return true;
  }

  /** Remember that an utterance was spoken (see {@link isSpoken}). */
  markSpoken(conversationId: string, contentKey: string): void {
    this.spoken.set(`${conversationId}:${contentKey}`, Date.now() + VOICE_MEMORY_TTL_MS);
    this.persistSpoken();
  }

  /**
   * Remember a user turn this client sent. A reply whose preceding user turn is
   * NOT in this set was sent from another client (portal, another device), so
   * this client must not autoplay it.
   */
  markLocalUserTurn(conversationId: string, contentKey: string): void {
    this.localUserTurns.set(
      `${conversationId}:${contentKey}`,
      Date.now() + VOICE_MEMORY_TTL_MS,
    );
    this.persistLocalUserTurns();
  }

  /** Whether this client sent the user turn (see {@link markLocalUserTurn}). */
  isLocalUserTurn(conversationId: string, contentKey: string): boolean {
    const key = `${conversationId}:${contentKey}`;
    const inMemory = this.localUserTurns.get(key);
    const expiresAt =
      inMemory ?? readJson<Record<string, number>>(LOCAL_USER_KEY, {})[key];
    if (expiresAt == null) return false;
    if (expiresAt <= Date.now()) {
      this.localUserTurns.delete(key);
      return false;
    }
    if (inMemory == null) this.localUserTurns.set(key, expiresAt);
    return true;
  }

  /** Record local chat activity (a user send or a reply in this client). */
  noteLocalActivity(at: number = Date.now()): void {
    this.lastLocalActivityAt = at;
    writeJson(LAST_ACTIVITY_KEY, at);
  }

  /** Last local chat activity (epoch ms), or null when never seen. */
  getLastLocalActivityAt(): number | null {
    return this.lastLocalActivityAt;
  }

  /**
   * Whether auto-voice is in standby: no local chat activity for `timeoutMs`.
   * Remote messages/notifications deliberately do not reset this.
   */
  isStandby(timeoutMs: number, now: number = Date.now()): boolean {
    if (this.lastLocalActivityAt == null) return false;
    return now - this.lastLocalActivityAt >= timeoutMs;
  }

  /** Drop all in-memory state (identity switch / sign-out). */
  reset(): void {
    this.states.clear();
    this.spoken.clear();
    this.localUserTurns.clear();
    this.lastLocalActivityAt = null;
    try {
      localStorage.removeItem(SPOKEN_KEY);
      localStorage.removeItem(LOCAL_USER_KEY);
      localStorage.removeItem(LAST_ACTIVITY_KEY);
    } catch {
      /* ignore */
    }
  }

  /** Close the cross-window channel (tests / teardown). */
  close(): void {
    try {
      this.channel?.close();
    } catch {
      /* ignore */
    }
    this.channel = null;
    if (
      this.storageListener &&
      typeof window !== 'undefined' &&
      typeof window.removeEventListener === 'function'
    ) {
      window.removeEventListener('storage', this.storageListener);
    }
    this.storageListener = null;
    this.listeners.clear();
    this.states.clear();
    this.spoken.clear();
    this.localUserTurns.clear();
  }

  private persistSpoken(): void {
    const now = Date.now();
    const out: Record<string, number> = {};
    for (const [key, expiresAt] of this.spoken) {
      if (expiresAt > now) out[key] = expiresAt;
    }
    this.spoken = new Map(Object.entries(out));
    writeJson(SPOKEN_KEY, out);
  }

  private persistLocalUserTurns(): void {
    const now = Date.now();
    const out: Record<string, number> = {};
    for (const [key, expiresAt] of this.localUserTurns) {
      if (expiresAt > now) out[key] = expiresAt;
    }
    this.localUserTurns = new Map(Object.entries(out));
    writeJson(LOCAL_USER_KEY, out);
  }

  private apply(event: VoiceActivityEvent, broadcast: boolean): void {
    const state = { ...this.getState(event.conversationId) };
    switch (event.type) {
      case 'auto-voice-toggle':
        state.autoVoice = event.enabled;
        writePersistedAutoVoice(event.conversationId, event.enabled);
        break;
      case 'speaking-start':
        state.speaking = true;
        state.source = event.source ?? 'auto';
        state.agentId = event.agentId ?? null;
        state.turnId = event.turnId;
        state.text = event.text;
        state.chunk = event.chunk ?? null;
        state.audioUrl = event.audioUrl ?? null;
        break;
      case 'chunk-progress':
        state.chunk = event.chunk;
        if (event.audioUrl !== undefined) state.audioUrl = event.audioUrl;
        break;
      case 'speaking-end':
      case 'cancel-speech':
        // A stop from a different rail must not clear the current utterance.
        if (event.source && state.source && event.source !== state.source) break;
        state.speaking = false;
        state.source = null;
        state.agentId = null;
        state.turnId = null;
        state.text = null;
        state.audioUrl = null;
        state.chunk = null;
        break;
    }
    this.states.set(event.conversationId, state);
    this.listeners.forEach((listener) => {
      try {
        listener(event);
      } catch {
        /* a broken listener must not break the rail */
      }
    });
    if (broadcast && this.channel) {
      try {
        this.channel.postMessage(event);
      } catch {
        /* channel closed */
      }
    }
  }
}

/**
 * Process-wide singleton. Clients that want an isolated store (tests, a second
 * app instance in the same page) can construct their own `VoiceActivityStore`.
 */
export const voiceActivityStore = new VoiceActivityStore();
