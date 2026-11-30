import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./stt-tts.js', () => ({
  createAndPollTts: vi.fn(),
  playAudioUrl: vi.fn(),
  listAudioModels: vi.fn(async () => []),
}));

import { createAndPollTts, listAudioModels, playAudioUrl } from './stt-tts.js';
import {
  contactTtsNeedsSetup,
  createSpeakTurnController,
  probeSpeakSetup,
} from './speak-turn.js';

function makeAudioEl(): HTMLAudioElement {
  const listeners = new Map<string, Set<() => void>>();
  return {
    pause: vi.fn(),
    src: '',
    addEventListener(type: string, fn: () => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
      if (type === 'ended') {
        queueMicrotask(() => fn());
      }
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn);
    },
  } as unknown as HTMLAudioElement;
}

describe('createSpeakTurnController', () => {  afterEach(() => {
    vi.clearAllMocks();
  });

  it('contactTtsNeedsSetup when effective model missing', () => {
    expect(contactTtsNeedsSetup(null)).toBe(true);
    expect(
      contactTtsNeedsSetup({
        agentId: 'a1',
        virtualAgentId: null,
        isOwner: false,
        canAdjust: true,
        canSetVoiceSample: true,
        ttsModelId: null,
        ttsVoiceConfigId: null,
        ttsVoicePreset: null,
        voiceSampleRef: null,
        voiceSampleTranscript: null,
        effectiveTtsModelId: null,
        effectiveTtsVoiceConfigId: null,
        effectiveVoicePreset: null,
        effectiveVoiceSampleRef: null,
        effectiveVoiceSampleTranscript: null,
      }),
    ).toBe(true);
    expect(
      contactTtsNeedsSetup({
        agentId: 'a1',
        virtualAgentId: null,
        isOwner: false,
        canAdjust: true,
        canSetVoiceSample: true,
        ttsModelId: 'tts-1',
        ttsVoiceConfigId: null,
        ttsVoicePreset: null,
        voiceSampleRef: null,
        voiceSampleTranscript: null,
        effectiveTtsModelId: 'tts-1',
        effectiveTtsVoiceConfigId: null,
        effectiveVoicePreset: null,
        effectiveVoiceSampleRef: null,
        effectiveVoiceSampleTranscript: null,
      }),
    ).toBe(false);
  });

  it('emits needs_setup when no model and no fallback', async () => {    const send = vi.fn(async (command: string) => {
      if (command === 'anx.agents.contact-tts.get') {
        return {
          ok: true,
          data: {
            agentId: 'a1',
            canAdjust: true,
            canSetVoiceSample: true,
            effectiveTtsModelId: null,
          },
        };
      }
      return { ok: true };
    });
    const ctrl = createSpeakTurnController({
      client: { send },
      agentId: 'a1',
      fallbackModelId: null,
    });
    await ctrl.speak('hello');
    expect(ctrl.getState().phase).toBe('needs_setup');
    expect(createAndPollTts).not.toHaveBeenCalled();
    ctrl.dispose();
  });

  it('speaks with the app-default model + voice when the contact has none', async () => {
    const send = vi.fn(async (command: string) => {
      if (command === 'anx.agents.contact-tts.get') {
        return {
          ok: true,
          data: {
            agentId: 'a1',
            canAdjust: true,
            canSetVoiceSample: true,
            effectiveTtsModelId: null,
            effectiveVoicePreset: null,
          },
        };
      }
      return { ok: true };
    });
    vi.mocked(createAndPollTts).mockResolvedValue({
      ok: true,
      audioUrl: 'data:audio/mpeg;base64,AQID',
      workloadId: 'w3',
    } as never);
    vi.mocked(playAudioUrl).mockImplementation(async () => makeAudioEl());

    const ctrl = createSpeakTurnController({
      client: { send },
      agentId: 'a1',
      fallbackModelId: 'fish-s1',
      fallbackVoiceId: 'ref-42',
    });
    await ctrl.speak('hello');
    expect(createAndPollTts).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ model: 'fish-s1', voice: 'ref-42' }),
      expect.anything(),
    );
    ctrl.dispose();
  });

  it('never leaks the app-default voice onto a contact model of its own', async () => {
    const send = vi.fn(async (command: string) => {
      if (command === 'anx.agents.contact-tts.get') {
        return {
          ok: true,
          data: {
            agentId: 'a1',
            canAdjust: true,
            canSetVoiceSample: true,
            effectiveTtsModelId: 'tts-1',
            // No voice of its own: the model default must be used, NOT `ref-42`.
            effectiveVoicePreset: null,
          },
        };
      }
      return { ok: true };
    });
    vi.mocked(createAndPollTts).mockResolvedValue({
      ok: true,
      audioUrl: 'data:audio/mpeg;base64,AQID',
      workloadId: 'w4',
    } as never);
    vi.mocked(playAudioUrl).mockImplementation(async () => makeAudioEl());

    const ctrl = createSpeakTurnController({
      client: { send },
      agentId: 'a1',
      fallbackModelId: 'fish-s1',
      fallbackVoiceId: 'ref-42',
    });
    await ctrl.speak('hello');
    expect(createAndPollTts).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ model: 'tts-1', voice: null }),
      expect.anything(),
    );
    ctrl.dispose();
  });

  it('cancels playing TTS and cancels workload', async () => {
    const send = vi.fn(async (command: string) => {
      if (command === 'anx.agents.contact-tts.get') {
        return {
          ok: true,
          data: {
            agentId: 'a1',
            isOwner: false,
            canAdjust: true,
            canSetVoiceSample: true,
            effectiveTtsModelId: 'tts-1',
            effectiveVoicePreset: 'alloy',
          },
        };
      }
      if (command === 'anx.inference.workloads.cancel') {
        return { ok: true };
      }
      return { ok: true };
    });
    vi.mocked(createAndPollTts).mockResolvedValue({
      ok: true,
      audioUrl: 'https://example/a.mp3',
      workloadId: 'w1',
    } as never);
    vi.mocked(playAudioUrl).mockImplementation(
      () =>
        new Promise<HTMLAudioElement>(() => {
          /* hang until cancel */
        }),
    );

    const ctrl = createSpeakTurnController({
      client: { send },
      agentId: 'a1',
      fallbackModelId: 'fallback',
    });
    const speakPromise = ctrl.speak('hello');
    await vi.waitFor(() => expect(ctrl.getState().phase).toBe('playing'));
    expect(ctrl.getState().workloadId).toBe('w1');

    await ctrl.cancel();
    expect(ctrl.getState().phase).toBe('idle');
    expect(send).toHaveBeenCalledWith('anx.inference.workloads.cancel', {
      workloadId: 'w1',
    });
    ctrl.dispose();
    await Promise.race([speakPromise, Promise.resolve()]);
  });

  it('replays cached audioUrl without recreating', async () => {
    const send = vi.fn(async () => ({
      ok: true,
      data: {
        agentId: 'a1',
        canSetVoiceSample: true,
        effectiveTtsModelId: 'tts-1',
        effectiveVoicePreset: 'alloy',
      },
    }));
    vi.mocked(createAndPollTts).mockResolvedValue({
      ok: true,
      audioUrl: 'https://example/cached.mp3',
      workloadId: 'w9',
    } as never);
    vi.mocked(playAudioUrl).mockImplementation(async () => makeAudioEl());

    const ctrl = createSpeakTurnController({
      client: { send },
      agentId: 'a1',
      fallbackModelId: 'fallback',
    });
    await ctrl.speak('hello');
    expect(ctrl.getState().phase).toBe('done');
    expect(ctrl.getState().audioUrl).toBe('https://example/cached.mp3');

    vi.mocked(createAndPollTts).mockClear();
    await ctrl.replay();
    expect(createAndPollTts).not.toHaveBeenCalled();
    expect(playAudioUrl).toHaveBeenCalledWith('https://example/cached.mp3');
    expect(ctrl.getState().phase).toBe('done');
    ctrl.dispose();
  });

  it('synthesises a different text instead of replaying the cached audio', async () => {
    const send = vi.fn(async () => ({
      ok: true,
      data: {
        agentId: 'a1',
        canSetVoiceSample: true,
        effectiveTtsModelId: 'tts-1',
        effectiveVoicePreset: 'alloy',
      },
    }));
    vi.mocked(createAndPollTts)
      .mockResolvedValueOnce({
        ok: true,
        audioUrl: 'https://example/first.mp3',
        workloadId: 'w1',
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        audioUrl: 'https://example/second.mp3',
        workloadId: 'w2',
      } as never);
    vi.mocked(playAudioUrl).mockImplementation(async () => makeAudioEl());

    const ctrl = createSpeakTurnController({
      client: { send },
      agentId: 'a1',
      fallbackModelId: 'fallback',
    });
    await ctrl.speak('first chunk');
    await ctrl.speak('second chunk');
    expect(createAndPollTts).toHaveBeenCalledTimes(2);
    expect(ctrl.getState().audioUrl).toBe('https://example/second.mp3');
    ctrl.dispose();
  });

  it('prepare synthesises without playing; playPrepared plays it', async () => {
    const send = vi.fn(async () => ({
      ok: true,
      data: {
        agentId: 'a1',
        canSetVoiceSample: true,
        effectiveTtsModelId: 'tts-1',
        effectiveVoicePreset: 'alloy',
      },
    }));
    vi.mocked(createAndPollTts).mockResolvedValue({
      ok: true,
      audioUrl: 'https://example/prepared.mp3',
      workloadId: 'w7',
    } as never);
    vi.mocked(playAudioUrl).mockImplementation(async () => makeAudioEl());

    const ctrl = createSpeakTurnController({
      client: { send },
      agentId: 'a1',
      fallbackModelId: 'fallback',
    });
    const prepared = await ctrl.prepare('hello');
    expect(prepared?.audioUrl).toBe('https://example/prepared.mp3');
    expect(playAudioUrl).not.toHaveBeenCalled();

    await ctrl.playPrepared(prepared!.audioUrl);
    expect(playAudioUrl).toHaveBeenCalledWith('https://example/prepared.mp3');
    ctrl.dispose();
  });

  it('passes contact voice sample to createAndPollTts', async () => {
    const send = vi.fn(async () => ({
      ok: true,
      data: {
        agentId: 'a1',
        canSetVoiceSample: true,
        effectiveTtsModelId: 'tts-1',
        effectiveVoicePreset: 'preset-1',
        effectiveVoiceSampleRef: { bucketId: 'ws', objectKey: 'a.wav' },
        effectiveVoiceSampleTranscript: 'sample words',
      },
    }));
    vi.mocked(createAndPollTts).mockResolvedValue({
      ok: true,
      audioUrl: 'data:audio/mpeg;base64,AQID',
      workloadId: 'w2',
    } as never);
    vi.mocked(playAudioUrl).mockImplementation(async () => makeAudioEl());

    const ctrl = createSpeakTurnController({
      client: { send },
      agentId: 'a1',
    });
    await ctrl.speak('hello');
    expect(createAndPollTts).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        model: 'tts-1',
        voice: 'preset-1',
        voiceSampleRef: { bucketId: 'ws', objectKey: 'a.wav' },
        voiceSampleTranscript: 'sample words',
      }),
      expect.anything(),
    );
    ctrl.dispose();
  });
});

describe('probeSpeakSetup (capability pre-flight)', () => {
  it('reports ready with a contact model when the lookup succeeds', async () => {
    const send = vi.fn(async () => ({
      ok: true,
      data: { agentId: 'a1', effectiveTtsModelId: 'tts-1' },
    }));
    const probe = await probeSpeakSetup({ send }, { agentId: 'a1' });
    expect(probe).toMatchObject({ ready: true, modelId: 'tts-1', source: 'contact' });
  });

  it('degrades a dead contact lookup to the app-default fallback (404 no longer blocks)', async () => {
    // The region answers a structured failure for an unreachable/global agent.
    const send = vi.fn(async () => ({ ok: false, code: 'NOT_FOUND', message: 'Agent not found' }));
    const probe = await probeSpeakSetup(
      { send },
      { agentId: 'global-agent', fallbackModelId: 'fish-s1' },
    );
    expect(probe).toMatchObject({ ready: true, modelId: 'fish-s1', source: 'fallback' });
    expect(probe.contact).toBeNull();
  });

  it('reports not ready when the lookup dies and there is no fallback', async () => {
    const send = vi.fn(async () => {
      throw new Error('transport down');
    });
    const probe = await probeSpeakSetup({ send }, { agentId: 'a1', fallbackModelId: null });
    expect(probe).toMatchObject({ ready: false, modelId: null, source: 'none' });
  });

  it('falls back to the subscription TTS model when the agent has none', async () => {
    vi.mocked(listAudioModels).mockResolvedValue([
      {
        id: 'tts-sub',
        displayName: 'TTS',
        modality: 'tts',
        modalities: ['tts'],
        modalityTransport: null,
        capabilities: [],
        runnable: true,
        externalModelId: null,
        dataPolicyBadges: [],
      },
    ]);
    const send = vi.fn(async () => ({
      ok: true,
      data: { agentId: 'a1', effectiveTtsModelId: null },
    }));
    const probe = await probeSpeakSetup({ send }, { agentId: 'a1' });
    expect(probe).toMatchObject({ ready: true, modelId: 'tts-sub', source: 'subscription' });
  });

  it('prefers GPT Audio mini over an earlier-listed TTS model', async () => {
    vi.mocked(listAudioModels).mockResolvedValue([
      {
        id: 'chatterbox',
        displayName: 'Chatterbox TTS',
        modality: 'tts',
        modalities: ['tts'],
        modalityTransport: null,
        capabilities: [],
        runnable: true,
        externalModelId: 'edge/chatterbox-tts',
        dataPolicyBadges: [],
      },
      {
        id: 'gpt-audio-mini',
        displayName: 'GPT Audio mini',
        modality: 'tts',
        modalities: ['stt', 'tts'],
        modalityTransport: null,
        capabilities: [],
        runnable: true,
        externalModelId: 'openai/gpt-audio-mini',
        dataPolicyBadges: [],
      },
    ]);
    const send = vi.fn(async () => ({
      ok: true,
      data: { agentId: 'a1', effectiveTtsModelId: null },
    }));
    const probe = await probeSpeakSetup({ send }, { agentId: 'a1' });
    expect(probe).toMatchObject({ ready: true, modelId: 'gpt-audio-mini', source: 'subscription' });
  });

  it('prefers Fish when GPT Audio is not available', async () => {
    vi.mocked(listAudioModels).mockResolvedValue([
      {
        id: 'chatterbox',
        displayName: 'Chatterbox TTS',
        modality: 'tts',
        modalities: ['tts'],
        modalityTransport: null,
        capabilities: [],
        runnable: true,
        externalModelId: 'edge/chatterbox-tts',
        dataPolicyBadges: [],
      },
      {
        id: 'fish-tts',
        displayName: 'Fish Audio',
        modality: 'tts',
        modalities: ['tts'],
        modalityTransport: null,
        capabilities: [],
        runnable: true,
        externalModelId: 'fish_audio/tts',
        dataPolicyBadges: [],
      },
    ]);
    const send = vi.fn(async () => ({
      ok: true,
      data: { agentId: 'a1', effectiveTtsModelId: null },
    }));
    const probe = await probeSpeakSetup({ send }, { agentId: 'a1' });
    expect(probe).toMatchObject({ ready: true, modelId: 'fish-tts', source: 'subscription' });
  });

  it('skips the lookup entirely when there is no agent (fallback only)', async () => {
    const send = vi.fn(async () => ({ ok: true }));
    const probe = await probeSpeakSetup({ send }, { agentId: null, fallbackModelId: 'm1' });
    expect(probe).toMatchObject({ ready: true, source: 'fallback' });
    expect(send).not.toHaveBeenCalled();
  });
});
