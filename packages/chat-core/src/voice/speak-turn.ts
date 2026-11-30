import {
  createAndPollTts,
  listAudioModels,
  playAudioUrl,
  type AudioModelListItem,
  type TtsPlaybackResult,
} from './stt-tts.js';

type SendResult =
  | { ok: true; data?: unknown; kind?: string }
  | {
      ok: false;
      kind: string;
      message?: string;
      [key: string]: unknown;
    };

type CommandClient = {
  send: (
    command: string,
    payload?: Record<string, unknown>,
    opts?: { requestId?: string },
  ) => Promise<SendResult | unknown>;
};

function unwrapData(result: unknown): Record<string, unknown> {
  if (!result || typeof result !== 'object') return {};
  const r = result as Record<string, unknown>;
  if (r.data && typeof r.data === 'object') return r.data as Record<string, unknown>;
  if (r.responseObject && typeof r.responseObject === 'object') {
    return r.responseObject as Record<string, unknown>;
  }
  return r;
}

export type ContactVoiceSampleRef = {
  bucketId: string;
  objectKey: string;
};

export type ContactTtsView = {
  agentId: string;
  virtualAgentId: string | null;
  isOwner: boolean;
  canAdjust: boolean;
  /** Owners may still upload a chat-side custom WAV onto the contact. */
  canSetVoiceSample: boolean;
  ttsModelId: string | null;
  ttsVoiceConfigId: string | null;
  ttsVoicePreset: string | null;
  voiceSampleRef: ContactVoiceSampleRef | null;
  voiceSampleTranscript: string | null;
  effectiveTtsModelId: string | null;
  effectiveTtsVoiceConfigId: string | null;
  /** Resolved voice preset string for `anx.inference.tts.create` (`voice`). */
  effectiveVoicePreset: string | null;
  effectiveVoiceSampleRef: ContactVoiceSampleRef | null;
  effectiveVoiceSampleTranscript: string | null;
};

export type SpeakTurnPhase = 'idle' | 'processing' | 'playing' | 'done' | 'error' | 'needs_setup';

export type SpeakTurnState = {
  phase: SpeakTurnPhase;
  errorMessage: string | null;
  audioUrl: string | null;
  workloadId: string | null;
  /**
   * The text this controller is speaking (or last spoke). Null when idle.
   * Lets a chat surface highlight the spoken message and a companion window
   * render live subtitles without re-deriving the utterance from the turn list.
   */
  text: string | null;
};

export type SpeakTurnController = {
  getState: () => SpeakTurnState;
  subscribe: (listener: (state: SpeakTurnState) => void) => () => void;
  speak: (text: string, opts?: { forceRecreate?: boolean }) => Promise<void>;
  /**
   * Synthesise `text` without playing it (parallel chunk synthesis). Returns the
   * audio URL, or null when no model is configured / synthesis failed.
   */
  prepare: (
    text: string,
    opts?: { signal?: AbortSignal },
  ) => Promise<{ audioUrl: string; workloadId: string } | null>;
  /** Play an audio URL produced by {@link prepare}. */
  playPrepared: (audioUrl: string) => Promise<void>;
  cancel: () => Promise<void>;
  replay: () => Promise<void>;
  dispose: () => void;
};

function parseVoiceSampleRef(raw: unknown): ContactVoiceSampleRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const bucketId = typeof r.bucketId === 'string' ? r.bucketId.trim() : '';
  const objectKey = typeof r.objectKey === 'string' ? r.objectKey.trim() : '';
  if (!bucketId || !objectKey) return null;
  return { bucketId, objectKey };
}

function mapContactTtsView(data: Record<string, unknown>, agentId: string): ContactTtsView {
  return {
    agentId: String(data.agentId || agentId),
    virtualAgentId:
      data.virtualAgentId != null && String(data.virtualAgentId).trim()
        ? String(data.virtualAgentId)
        : null,
    isOwner: Boolean(data.isOwner),
    canAdjust: Boolean(data.canAdjust),
    canSetVoiceSample: data.canSetVoiceSample !== false,
    ttsModelId: data.ttsModelId != null ? String(data.ttsModelId) : null,
    ttsVoiceConfigId: data.ttsVoiceConfigId != null ? String(data.ttsVoiceConfigId) : null,
    ttsVoicePreset: data.ttsVoicePreset != null ? String(data.ttsVoicePreset) : null,
    voiceSampleRef: parseVoiceSampleRef(data.voiceSampleRef),
    voiceSampleTranscript:
      data.voiceSampleTranscript != null ? String(data.voiceSampleTranscript) : null,
    effectiveTtsModelId:
      data.effectiveTtsModelId != null ? String(data.effectiveTtsModelId) : null,
    effectiveTtsVoiceConfigId:
      data.effectiveTtsVoiceConfigId != null ? String(data.effectiveTtsVoiceConfigId) : null,
    effectiveVoicePreset:
      data.effectiveVoicePreset != null ? String(data.effectiveVoicePreset) : null,
    effectiveVoiceSampleRef: parseVoiceSampleRef(data.effectiveVoiceSampleRef),
    effectiveVoiceSampleTranscript:
      data.effectiveVoiceSampleTranscript != null
        ? String(data.effectiveVoiceSampleTranscript)
        : null,
  };
}

/**
 * Outcome of a contact-TTS lookup.
 *
 * `view: null` means "no contact override" and is a *normal* answer: the agent
 * may be unreachable for `userId` (e.g. a global/public agent the caller cannot
 * `getForChat`), which the backend reports as 404 `Agent not found`. That is not
 * a reason to abort a speak turn — the host's app-default TTS model can still
 * serve it — so it degrades to `null` instead of throwing.
 *
 * A transport failure (the command never reached the server) is the only case
 * that throws; callers that must not fail a turn catch it explicitly.
 */
async function fetchContactTts(
  client: CommandClient,
  agentId: string,
  virtualAgentId?: string | null,
): Promise<ContactTtsView | null> {
  const result = await client.send('anx.agents.contact-tts.get', {
    agentId,
    ...(virtualAgentId ? { virtualAgentId } : {}),
  });
  if (result && typeof result === 'object' && 'ok' in result && (result as SendResult).ok === false) {
    // Any structured rejection (404 not-found, 401/403, validation) means "no
    // contact override is available" — never a hard failure of the turn.
    return null;
  }
  const data = unwrapData(result);
  if (!data.agentId && !data.effectiveTtsModelId) return null;
  return mapContactTtsView(data, agentId);
}

/**
 * Best-effort lookup used on the speak path: a thrown transport error is
 * swallowed (one log) so a flaky command channel never blocks spoken replies.
 */
async function tryFetchContactTts(
  client: CommandClient,
  agentId: string,
  virtualAgentId?: string | null,
): Promise<ContactTtsView | null> {
  try {
    return await fetchContactTts(client, agentId, virtualAgentId);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('anx.chat.speak: contact-tts lookup failed; continuing without override', error);
    return null;
  }
}

export async function getContactTts(
  client: CommandClient,
  input: { agentId: string; virtualAgentId?: string | null },
): Promise<ContactTtsView | null> {
  return fetchContactTts(client, input.agentId, input.virtualAgentId);
}

/**
 * True when chat UI should open TTS setup (agent/contact has no effective model).
 * Ignores portal fallback model — that is for auto-voice soft-start only.
 */
export function contactTtsNeedsSetup(view: ContactTtsView | null): boolean {
  return !view?.effectiveTtsModelId;
}

/** Message shown when a speak turn cannot run because no TTS model resolves. */
export const SPEAK_NEEDS_SETUP_MESSAGE = 'Configure a TTS model to speak replies.';

/** Result of {@link probeSpeakSetup}: whether a speak turn can run, and why. */
export type SpeakSetupProbe = {
  /** True when at least one model (contact override, host default, or subscription) resolves. */
  ready: boolean;
  /** The model that would be used, or null. */
  modelId: string | null;
  /** Where the model came from, for the UI to explain the state. */
  source: 'contact' | 'fallback' | 'subscription' | 'none';
  /** The contact view when the lookup returned one (null on 404/transport error). */
  contact: ContactTtsView | null;
};

/**
 * First runnable TTS model entitled by the caller's subscription.
 *
 * A fresh install has no app-default TTS and an agent may not pin one, but the
 * subscription usually includes TTS models. This is the last-resort fallback so
 * auto-voice works without extra configuration; it returns null only when the
 * subscription has no runnable TTS model at all.
 */
async function resolveSubscriptionTtsModel(client: CommandClient): Promise<string | null> {
  try {
    const models = await listAudioModels(client, 'tts');
    return pickDefaultTtsModel(models);
  } catch {
    return null;
  }
}

/**
 * Platform default TTS model, by availability in the caller's subscription.
 *
 * Prefer a model that returns inline, browser-playable audio (GPT Audio mini),
 * then Fish Audio, then any runnable model. The order matters: some models
 * (e.g. a ComfyUI/edge TTS) return only a JWT-gated serve URL, which
 * `new Audio(url)` cannot play ("media resource ... was not suitable").
 */
const TTS_DEFAULT_PREFERENCE = [/gpt[-_ ]?audio/i, /fish/i];

function pickDefaultTtsModel(models: AudioModelListItem[]): string | null {
  const runnable = models.filter((model) => model.runnable !== false);
  for (const pattern of TTS_DEFAULT_PREFERENCE) {
    const match = runnable.find((model) =>
      pattern.test(`${model.externalModelId || ''} ${model.displayName} ${model.id}`),
    );
    if (match) return match.id;
  }
  return runnable[0]?.id ?? null;
}

/**
 * Pre-flight for the Speak button / auto-voice: resolve whether a TTS model is
 * available without starting synthesis. Mirrors the resolution inside the
 * controller — a contact override wins over the host's app-default fallback.
 *
 * Safe to call on every voice-mode toggle: a dead `contact-tts.get` (404 for an
 * unreachable agent, or a transport error) degrades to "no override" instead of
 * throwing, so the caller can still fall back to the app default.
 */
export async function probeSpeakSetup(
  client: CommandClient,
  input: {
    agentId?: string | null;
    virtualAgentId?: string | null;
    fallbackModelId?: string | null;
  },
): Promise<SpeakSetupProbe> {
  const contact = input.agentId
    ? await tryFetchContactTts(client, input.agentId, input.virtualAgentId)
    : null;
  if (contact?.effectiveTtsModelId) {
    return { ready: true, modelId: contact.effectiveTtsModelId, source: 'contact', contact };
  }
  const fallback = input.fallbackModelId?.trim() || null;
  if (fallback) return { ready: true, modelId: fallback, source: 'fallback', contact };
  // No agent pin and no app default: use the subscription's first runnable TTS
  // model so a fresh install can speak without extra configuration.
  const subscription = await resolveSubscriptionTtsModel(client);
  if (subscription) {
    return { ready: true, modelId: subscription, source: 'subscription', contact };
  }
  return { ready: false, modelId: null, source: 'none', contact };
}

export async function setContactTts(
  client: CommandClient,
  input: {
    agentId: string;
    ttsModelId: string;
    ttsVoiceConfigId?: string | null;
    ttsVoicePreset?: string | null;
    voiceSampleRef?: ContactVoiceSampleRef | null;
    voiceSampleTranscript?: string | null;
    clearVoiceSample?: boolean;
    virtualAgentId?: string | null;
  },
): Promise<ContactTtsView | null> {
  const payload: Record<string, unknown> = {
    agentId: input.agentId,
    ttsModelId: input.ttsModelId,
  };
  if (input.ttsVoiceConfigId != null) payload.ttsVoiceConfigId = input.ttsVoiceConfigId;
  if (input.ttsVoicePreset != null) payload.ttsVoicePreset = input.ttsVoicePreset;
  if (input.clearVoiceSample) {
    payload.voiceSampleRef = null;
    payload.voiceSampleTranscript = null;
  } else if (input.voiceSampleRef) {
    payload.voiceSampleRef = input.voiceSampleRef;
    if (input.voiceSampleTranscript != null) {
      payload.voiceSampleTranscript = input.voiceSampleTranscript;
    }
  } else if (input.voiceSampleRef === null) {
    payload.voiceSampleRef = null;
    payload.voiceSampleTranscript = null;
  } else if (input.voiceSampleTranscript != null) {
    payload.voiceSampleTranscript = input.voiceSampleTranscript;
  }
  if (input.virtualAgentId) payload.virtualAgentId = input.virtualAgentId;

  const result = await client.send('anx.agents.contact-tts.set', payload);
  if (result && typeof result === 'object' && 'ok' in result && (result as SendResult).ok === false) {
    const fail = result as Extract<SendResult, { ok: false }>;
    throw new Error(fail.message || 'Failed to save voice settings');
  }
  return mapContactTtsView(unwrapData(result), input.agentId);
}

export async function clearContactTts(
  client: CommandClient,
  input: { agentId: string; virtualAgentId?: string | null },
): Promise<ContactTtsView | null> {
  const result = await client.send('anx.agents.contact-tts.clear', {
    agentId: input.agentId,
    ...(input.virtualAgentId ? { virtualAgentId: input.virtualAgentId } : {}),
  });
  if (result && typeof result === 'object' && 'ok' in result && (result as SendResult).ok === false) {
    const fail = result as Extract<SendResult, { ok: false }>;
    throw new Error(fail.message || 'Failed to clear voice settings');
  }
  return mapContactTtsView(unwrapData(result), input.agentId);
}

/**
 * Per-turn TTS controller: process → play → done, with cancel / replay.
 * Emits `needs_setup` when no effective TTS model is configured.
 */
export function createSpeakTurnController(opts: {
  client: CommandClient;
  agentId?: string | null;
  virtualAgentId?: string | null;
  /** Fallback when contact-tts has no model. */
  fallbackModelId?: string | null;
  /**
   * Voice preset for `fallbackModelId` (the host's app-default voice). Only
   * applied while the fallback model is in effect — once the contact has a model
   * of its own, that model owns its voice and this is ignored, so an app default
   * can never leak a `reference_id` from one model into another.
   */
  fallbackVoiceId?: string | null;
  /**
   * Optional WAV clone sample for `fallbackModelId` (a `voice-cloning` model).
   * Same scoping rule as {@link fallbackVoiceId}: only used while the fallback
   * model is in effect, so a clone never crosses onto the contact's own model.
   */
  fallbackVoiceSampleRef?: ContactVoiceSampleRef | null;
  /** Transcript for {@link fallbackVoiceSampleRef}. */
  fallbackVoiceSampleTranscript?: string | null;
  /** Lip-sync: MediaStream from the TTS AudioContext graph (null when done). */
  onPlaybackStream?: (
    stream: MediaStream | null,
    audioContext: AudioContext | null,
  ) => void;
}): SpeakTurnController {
  let state: SpeakTurnState = {
    phase: 'idle',
    errorMessage: null,
    audioUrl: null,
    workloadId: null,
    text: null,
  };
  const listeners = new Set<(s: SpeakTurnState) => void>();
  let abort: AbortController | null = null;
  let audio: HTMLAudioElement | null = null;
  let disposed = false;

  const emit = (patch: Partial<SpeakTurnState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l(state));
  };

  const stopAudio = () => {
    if (!audio) return;
    try {
      audio.pause();
      audio.src = '';
    } catch {
      /* ignore */
    }
    audio = null;
    opts.onPlaybackStream?.(null, null);
  };

  const cancelWorkload = async (workloadId: string | null) => {
    if (!workloadId) return;
    try {
      await opts.client.send('anx.inference.workloads.cancel', { workloadId });
    } catch {
      /* best-effort */
    }
  };

  const playUrl = async (url: string) => {
    stopAudio();
    emit({ phase: 'playing', errorMessage: null, audioUrl: url });
    try {
      const el = opts.onPlaybackStream
        ? await playAudioUrl(url, { onPlaybackStream: opts.onPlaybackStream })
        : await playAudioUrl(url);
      audio = el;
      await new Promise<void>((resolve) => {
        const done = () => {
          el.removeEventListener('ended', done);
          el.removeEventListener('error', done);
          resolve();
        };
        el.addEventListener('ended', done);
        el.addEventListener('error', done);
      });
      if (!disposed && state.phase === 'playing') {
        emit({ phase: 'done' });
      }
    } catch (err) {
      emit({
        phase: 'error',
        errorMessage: err instanceof Error ? err.message : 'Audio playback failed',
      });
    }
  };

  /**
   * Resolve the effective model/voice once per controller. Parallel chunk
   * synthesis would otherwise issue one contact-tts lookup per chunk.
   */
  let cachedContactView: ContactTtsView | null | undefined;
  let cachedSubscriptionModel: string | null | undefined;
  async function resolveVoiceSettings(): Promise<{
    modelId: string | null;
    voice: string | null;
    voiceSampleRef: ContactVoiceSampleRef | null;
    voiceSampleTranscript: string | null;
  }> {
    let modelId = opts.fallbackModelId || null;
    const usingFallback = Boolean(modelId);
    let voice: string | null = modelId ? opts.fallbackVoiceId || null : null;
    let voiceSampleRef: ContactVoiceSampleRef | null = usingFallback
      ? opts.fallbackVoiceSampleRef ?? null
      : null;
    let voiceSampleTranscript: string | null = usingFallback
      ? opts.fallbackVoiceSampleTranscript ?? null
      : null;
    if (opts.agentId) {
      if (cachedContactView === undefined) {
        cachedContactView = await tryFetchContactTts(
          opts.client,
          opts.agentId,
          opts.virtualAgentId,
        );
      }
      const contactView = cachedContactView;
      if (contactView?.effectiveTtsModelId) {
        modelId = contactView.effectiveTtsModelId;
        voice = null;
        voiceSampleRef = null;
        voiceSampleTranscript = null;
      }
      if (contactView?.effectiveVoicePreset) voice = contactView.effectiveVoicePreset;
      if (contactView?.effectiveVoiceSampleRef) {
        voiceSampleRef = contactView.effectiveVoiceSampleRef;
      }
      if (contactView?.effectiveVoiceSampleTranscript) {
        voiceSampleTranscript = contactView.effectiveVoiceSampleTranscript;
      }
    }
    // No agent pin and no app default: fall back to the subscription's first
    // runnable TTS model (cached once per controller).
    if (!modelId) {
      if (cachedSubscriptionModel === undefined) {
        cachedSubscriptionModel = await resolveSubscriptionTtsModel(opts.client);
      }
      if (cachedSubscriptionModel) {
        modelId = cachedSubscriptionModel;
        voice = null;
        voiceSampleRef = null;
        voiceSampleTranscript = null;
      }
    }
    return { modelId, voice, voiceSampleRef, voiceSampleTranscript };
  }

  /** Synthesise one chunk without playing it (shared by speak / prepare). */
  async function synthesize(
    text: string,
    signal?: AbortSignal,
  ): Promise<
    | { ok: true; audioUrl: string; workloadId: string }
    | { ok: false; errorMessage: string; workloadId?: string; needsSetup?: boolean }
  > {
    const trimmed = String(text || '').trim();
    if (!trimmed) return { ok: false, errorMessage: 'Nothing to read aloud.' };
    const { modelId, voice, voiceSampleRef, voiceSampleTranscript } =
      await resolveVoiceSettings();
    if (!modelId) {
      return { ok: false, needsSetup: true, errorMessage: SPEAK_NEEDS_SETUP_MESSAGE };
    }
    const result: TtsPlaybackResult = await createAndPollTts(
      opts.client,
      { model: modelId, text: trimmed, voice, voiceSampleRef, voiceSampleTranscript },
      { signal, intervalMs: 800, maxAttempts: 60 },
    );
    if (!result.ok) {
      return {
        ok: false,
        errorMessage: result.errorMessage || 'Voice generation failed',
        workloadId: result.workloadId,
      };
    }
    return { ok: true, audioUrl: result.audioUrl, workloadId: result.workloadId };
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    async speak(text, speakOpts) {
      if (disposed) return;
      const trimmed = String(text || '').trim();
      if (!trimmed) {
        emit({ phase: 'error', errorMessage: 'Nothing to read aloud.' });
        return;
      }
      if (
        !speakOpts?.forceRecreate &&
        state.audioUrl &&
        state.phase === 'done' &&
        // Only replay the cached audio for the SAME text. A different chunk must
        // be synthesised, or the queue repeats the previous output.
        state.text === trimmed
      ) {
        await playUrl(state.audioUrl);
        return;
      }
      if (abort) {
        abort.abort();
        abort = null;
      }
      stopAudio();
      abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
      emit({ phase: 'processing', errorMessage: null, workloadId: null, text: trimmed });

      const result = await synthesize(trimmed, abort?.signal);
      if (disposed) return;
      if (!result.ok) {
        emit({
          phase: result.needsSetup ? 'needs_setup' : 'error',
          errorMessage: result.errorMessage,
          workloadId: result.workloadId || null,
        });
        return;
      }
      emit({ workloadId: result.workloadId, audioUrl: result.audioUrl });
      await playUrl(result.audioUrl);
    },
    async prepare(text, prepareOpts) {
      if (disposed) return null;
      const result = await synthesize(text, prepareOpts?.signal);
      if (!result.ok) return null;
      return { audioUrl: result.audioUrl, workloadId: result.workloadId };
    },
    async playPrepared(audioUrl) {
      if (disposed) return;
      await playUrl(audioUrl);
    },
    async cancel() {
      if (abort) {
        abort.abort();
        abort = null;
      }
      const workloadId = state.workloadId;
      stopAudio();
      await cancelWorkload(workloadId);
      emit({ phase: 'idle', errorMessage: null, text: null });
    },
    async replay() {
      if (state.audioUrl) {
        await playUrl(state.audioUrl);
        return;
      }
      emit({ phase: 'error', errorMessage: 'Nothing to replay yet.' });
    },
    dispose() {
      disposed = true;
      if (abort) abort.abort();
      stopAudio();
      state = { ...state, text: null };
      listeners.clear();
    },
  };
}
