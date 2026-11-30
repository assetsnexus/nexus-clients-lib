/**
 * Quick per-agent TTS configuration, opened from the "Auto voice" control.
 *
 * The full voice editor lives in the host's settings surface; this is the
 * in-chat shortcut so a user can see *which* voice an agent will use, test it,
 * and (where the region allows it) set a personal override without leaving the
 * conversation.
 *
 * Resolution mirrors the speak rail exactly:
 *   1. a contact override (`anx.agents.contact-tts.get` → `ttsModelId`),
 *   2. the agent profile default (`effectiveTtsModelId`),
 *   3. the host's app-default fallback (`fallbackModelId`),
 *   4. the inference-side platform default (`stt.models.list` → `defaultModelId`).
 *
 * Owners of an agent cannot set a model override (the region rejects it — the
 * agent profile is authoritative); the dialog shows the profile default and
 * still lets them test it. Non-owners may save/reset an override.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearContactTts,
  createAndPollTts,
  getContactTts,
  listAudioModelsWithDefault,
  listTtsVoices,
  playAudioUrl,
  setContactTts,
  type AudioModelListItem,
  type CommandClient,
  type ContactTtsView,
  type TtsVoiceListItem,
} from '@nexus/chat-core';

/** Short sample read aloud by the test button (long enough to judge a voice). */
export const TTS_DIALOG_TEST_PHRASE = 'Hi, this is how I sound.';

type TtsClient = CommandClient & {
  /** Host hook that turns a JWT-gated region URL into a playable data URL. */
  fetchAudio?: (url: string) => Promise<string | null>;
};

export type TtsSettingsDialogProps = {
  open: boolean;
  onClose: () => void;
  client: TtsClient | null;
  agentId: string | null;
  virtualAgentId?: string | null;
  /** Display name for the header ("Voice · Selene"). */
  agentName?: string | null;
  /** Host app-default TTS used when neither the contact nor the agent pins one. */
  fallbackModelId?: string | null;
  fallbackVoiceId?: string | null;
  fallbackVoiceSampleRef?: { bucketId: string; objectKey: string } | null;
  fallbackVoiceSampleTranscript?: string | null;
  /** Fired after a save/reset so the host can re-probe its speak setup. */
  onChanged?: () => void;
};

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? '');
}

export function TtsSettingsDialog({
  open,
  onClose,
  client,
  agentId,
  virtualAgentId = null,
  agentName = null,
  fallbackModelId = null,
  fallbackVoiceId = null,
  fallbackVoiceSampleRef = null,
  fallbackVoiceSampleTranscript = null,
  onChanged,
}: TtsSettingsDialogProps) {
  const [view, setView] = useState<ContactTtsView | null>(null);
  const [models, setModels] = useState<AudioModelListItem[]>([]);
  /** Platform default TTS model resolved by the inference side. */
  const [defaultModelId, setDefaultModelId] = useState<string | null>(null);
  const [voices, setVoices] = useState<TtsVoiceListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Selected override model ('' = inherit the agent profile default). */
  const [modelId, setModelId] = useState('');
  const [voiceId, setVoiceId] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      audio.pause();
      audio.src = '';
    } catch {
      /* ignore */
    }
    audioRef.current = null;
  }, []);

  // Load the contact view + entitled models whenever the dialog opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setActionError(null);
    setNotice(null);
    void (async () => {
      try {
        const [contactView, modelResult] = await Promise.all([
          agentId
            ? getContactTts(client!, { agentId, virtualAgentId }).catch(() => null)
            : Promise.resolve(null),
          listAudioModelsWithDefault(client!, 'tts').catch(() => ({
            models: [] as AudioModelListItem[],
            defaultModelId: null,
          })),
        ]);
        if (cancelled) return;
        setView(contactView);
        setModels(modelResult.models);
        setDefaultModelId(modelResult.defaultModelId);
        setModelId(contactView?.ttsModelId ?? '');
        setVoiceId(contactView?.ttsVoicePreset ?? '');
      } catch (err) {
        if (!cancelled) setLoadError(errorMessageOf(err) || 'Could not load voice settings.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, client, agentId, virtualAgentId]);

  // Voice list is model-scoped; reload when the selected model changes.
  useEffect(() => {
    if (!open) return;
    const effective = modelId || view?.effectiveTtsModelId || fallbackModelId || '';
    if (!client || !effective) {
      setVoices([]);
      return;
    }
    let cancelled = false;
    void listTtsVoices(client, { modelId: effective })
      .then((result) => {
        if (!cancelled) setVoices(result.voices);
      })
      .catch(() => {
        if (!cancelled) setVoices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, client, modelId, view?.effectiveTtsModelId, fallbackModelId]);

  useEffect(() => stopAudio, [stopAudio, modelId]);

  const canAdjust = view?.canAdjust !== false && Boolean(agentId);
  const hasOverride = Boolean(view?.ttsModelId);

  /** The model a test/speak turn would actually use right now. */
  const effectiveModelId = useMemo(
    () => modelId || view?.effectiveTtsModelId || fallbackModelId || defaultModelId || '',
    [modelId, view?.effectiveTtsModelId, fallbackModelId, defaultModelId],
  );
  const effectiveVoiceId = useMemo(
    () =>
      voiceId ||
      (modelId ? '' : view?.effectiveVoicePreset) ||
      (modelId ? '' : fallbackVoiceId) ||
      '',
    [voiceId, modelId, view?.effectiveVoicePreset, fallbackVoiceId],
  );

  const voiceOptions = useMemo(() => {
    const list = voices.map((v) => ({ id: v.id, title: v.title || v.id }));
    const current = voiceId.trim();
    if (current && !list.some((o) => o.id === current)) {
      list.unshift({ id: current, title: `${current} (custom)` });
    }
    return list;
  }, [voices, voiceId]);

  const save = useCallback(async () => {
    if (!client || !agentId) return;
    setSaving(true);
    setActionError(null);
    setNotice(null);
    try {
      const next = modelId
        ? await setContactTts(client, {
            agentId,
            ttsModelId: modelId,
            ttsVoicePreset: voiceId.trim() || null,
            virtualAgentId,
          })
        : await clearContactTts(client, { agentId, virtualAgentId });
      setView(next);
      setModelId(next?.ttsModelId ?? '');
      setVoiceId(next?.ttsVoicePreset ?? '');
      setNotice(modelId ? 'Voice saved.' : 'Reset to the agent default.');
      onChanged?.();
    } catch (err) {
      setActionError(errorMessageOf(err) || 'Could not save voice settings.');
    } finally {
      setSaving(false);
    }
  }, [client, agentId, virtualAgentId, modelId, voiceId, onChanged]);

  const reset = useCallback(async () => {
    if (!client || !agentId) return;
    setSaving(true);
    setActionError(null);
    setNotice(null);
    try {
      const next = await clearContactTts(client, { agentId, virtualAgentId });
      setView(next);
      setModelId('');
      setVoiceId('');
      setNotice('Reset to the agent default.');
      onChanged?.();
    } catch (err) {
      setActionError(errorMessageOf(err) || 'Could not reset voice settings.');
    } finally {
      setSaving(false);
    }
  }, [client, agentId, virtualAgentId, onChanged]);

  const test = useCallback(async () => {
    if (!client || !effectiveModelId) return;
    stopAudio();
    setTesting(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await createAndPollTts(
        client,
        {
          model: effectiveModelId,
          text: TTS_DIALOG_TEST_PHRASE,
          voice: effectiveVoiceId || undefined,
          voiceSampleRef: modelId ? undefined : fallbackVoiceSampleRef ?? undefined,
          voiceSampleTranscript: modelId ? undefined : fallbackVoiceSampleTranscript ?? undefined,
        },
        { intervalMs: 800, maxAttempts: 60 },
      );
      if (!result.ok) {
        setActionError(result.errorMessage || 'The voice test failed.');
        return;
      }
      audioRef.current = await playAudioUrl(result.audioUrl);
    } catch (err) {
      setActionError(errorMessageOf(err) || 'The voice test failed.');
    } finally {
      setTesting(false);
    }
  }, [
    client,
    effectiveModelId,
    effectiveVoiceId,
    modelId,
    fallbackVoiceSampleRef,
    fallbackVoiceSampleTranscript,
    stopAudio,
  ]);

  if (!open) return null;

  const selectedModel = models.find((m) => m.id === effectiveModelId) ?? null;
  const modelLabel = selectedModel?.displayName || effectiveModelId || '—';

  return (
    <div className="nexus-chat__sheet-backdrop" onClick={onClose} role="presentation">
      <div
        className="nexus-chat__sheet nexus-chat__context-panel nexus-chat__tts-dialog"
        role="dialog"
        aria-label="Voice settings"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="nexus-chat__sheet-header">
          <strong>{agentName ? `Voice · ${agentName}` : 'Voice settings'}</strong>
          <button type="button" className="nexus-chat__btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {loading ? <p className="nexus-chat__muted">Loading voice settings…</p> : null}
        {loadError ? <p className="nexus-chat__error">{loadError}</p> : null}

        {!loading ? (
          <>
            <section className="nexus-chat__context-section">
              <h4>{hasOverride ? 'Custom voice' : 'Agent default'}</h4>
              <div className="nexus-chat__muted">
                {modelLabel}
                {effectiveVoiceId ? ` · ${effectiveVoiceId}` : ''}
              </div>
              {!hasOverride && view?.effectiveTtsModelId ? (
                <div className="nexus-chat__muted">From the agent profile.</div>
              ) : null}
              {!view?.effectiveTtsModelId && !fallbackModelId ? (
                <div className="nexus-chat__muted">
                  No model pinned; the subscription&apos;s first TTS model is used.
                </div>
              ) : null}
            </section>

            {canAdjust ? (
              <section className="nexus-chat__context-section">
                <h4>Override for this agent</h4>
                <label className="nexus-chat__tts-field">
                  <span>Model</span>
                  <select
                    className="nexus-chat__select"
                    value={modelId}
                    disabled={saving || !client}
                    onChange={(e) => {
                      setModelId(e.target.value);
                      setVoiceId('');
                    }}
                  >
                    <option value="">Use agent default</option>
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName || m.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="nexus-chat__tts-field">
                  <span>Voice</span>
                  <select
                    className="nexus-chat__select"
                    value={voiceId}
                    disabled={saving || !client || !effectiveModelId}
                    onChange={(e) => setVoiceId(e.target.value)}
                  >
                    <option value="">Model default</option>
                    {voiceOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="nexus-chat__tts-actions">
                  <button
                    type="button"
                    className="nexus-chat__btn nexus-chat__btn--primary"
                    disabled={saving || !client}
                    onClick={() => void save()}
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    className="nexus-chat__btn"
                    disabled={saving || !client || !hasOverride}
                    onClick={() => void reset()}
                  >
                    Reset
                  </button>
                </div>
              </section>
            ) : (
              <section className="nexus-chat__context-section">
                <p className="nexus-chat__muted">
                  This is your agent&apos;s profile default. Change it in the agent profile.
                </p>
              </section>
            )}

            <div className="nexus-chat__tts-actions">
              <button
                type="button"
                className="nexus-chat__btn"
                disabled={testing || !client || !effectiveModelId}
                onClick={() => void test()}
              >
                {testing ? 'Testing…' : 'Test voice'}
              </button>
            </div>

            {actionError ? <p className="nexus-chat__error">{actionError}</p> : null}
            {notice ? <p className="nexus-chat__muted">{notice}</p> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
