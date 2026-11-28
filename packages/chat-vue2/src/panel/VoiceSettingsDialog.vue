<template>
  <div v-if="open" class="nexus-voice-dialog__backdrop" @click.self="$emit('close')">
    <div class="nexus-voice-dialog" role="dialog" aria-label="Voice settings" @click.stop>
      <div class="nexus-voice-dialog__head">
        <strong>{{ agentName ? `${L.voiceSettings} · ${agentName}` : L.voiceSettings }}</strong>
        <button type="button" class="nexus-voice-dialog__close" :aria-label="L.close" @click="$emit('close')">
          ×
        </button>
      </div>

      <p v-if="loading" class="nexus-voice-dialog__hint">{{ L.loading }}</p>
      <p v-else-if="loadError" class="nexus-voice-dialog__error">{{ loadError }}</p>

      <template v-else>
        <p class="nexus-voice-dialog__hint">{{ agentDefaultLabel }}</p>

        <template v-if="canAdjust">
          <label class="nexus-voice-dialog__field">
            <span>{{ L.model }}</span>
            <select v-model="modelId" class="nexus-voice-dialog__select" :disabled="saving">
              <option value="">{{ L.useAgentDefault }}</option>
              <option v-for="m in models" :key="m.id" :value="m.id">
                {{ m.displayName || m.id }}
              </option>
            </select>
          </label>
          <label class="nexus-voice-dialog__field">
            <span>{{ L.voicePreset }}</span>
            <select v-model="voiceId" class="nexus-voice-dialog__select" :disabled="saving || !effectiveModelId">
              <option value="">{{ L.optional }}</option>
              <option v-for="v in voiceOptions" :key="v.id" :value="v.id">
                {{ v.title }}
              </option>
            </select>
          </label>
        </template>
        <p v-else class="nexus-voice-dialog__hint">{{ L.agentVoiceHint }}</p>

        <div class="nexus-voice-dialog__actions">
          <button
            type="button"
            class="nexus-btn-link"
            :disabled="testing || !effectiveModelId"
            @click="testVoice"
          >
            {{ testing ? L.testingVoice : L.testVoice }}
          </button>
          <button
            v-if="canAdjust"
            type="button"
            class="nexus-btn"
            :disabled="saving"
            @click="save"
          >
            {{ saving ? L.saving : L.save }}
          </button>
          <button
            v-if="canAdjust"
            type="button"
            class="nexus-btn-link"
            :disabled="saving || !hasOverride"
            @click="reset"
          >
            {{ L.reset }}
          </button>
        </div>

        <p v-if="actionError" class="nexus-voice-dialog__error">{{ actionError }}</p>
        <p v-if="notice" class="nexus-voice-dialog__hint">{{ notice }}</p>
      </template>
    </div>
  </div>
</template>

<script>
import {
  createAndPollTts,
  playAudioUrl,
  listAudioModels,
  listTtsVoices,
  getContactTts,
  setContactTts,
  clearContactTts,
} from '@nexus/chat-core';
import { DEFAULT_PANEL_LABELS } from './labels';

/** Short sample read aloud by the Test voice button. */
const TEST_PHRASE = 'Hi, this is how I sound.';

/**
 * Quick per-agent voice dialog, mirroring the React `TtsSettingsDialog`.
 *
 * Resolution matches the speak rail: contact override -> agent profile default
 * -> host app fallback -> subscription. Owners of an agent cannot set a model
 * override (the region rejects it), so they see the profile default read-only
 * and can still test it.
 */
export default {
  name: 'VoiceSettingsDialog',
  props: {
    open: { type: Boolean, default: false },
    commandClient: { type: Object, default: null },
    agentId: { type: String, default: null },
    virtualAgentId: { type: String, default: null },
    agentName: { type: String, default: null },
    fallbackModelId: { type: String, default: null },
    fallbackVoiceId: { type: String, default: null },
    labels: { type: Object, default: null },
  },
  data() {
    return {
      loading: false,
      loadError: null,
      actionError: null,
      notice: null,
      view: null,
      models: [],
      voices: [],
      modelId: '',
      voiceId: '',
      saving: false,
      testing: false,
      testAudio: null,
    };
  },
  computed: {
    L() {
      return { ...DEFAULT_PANEL_LABELS, ...(this.labels || {}) };
    },
    canAdjust() {
      return Boolean(this.agentId) && (!this.view || this.view.canAdjust !== false);
    },
    hasOverride() {
      return Boolean(this.view && this.view.ttsModelId);
    },
    effectiveModelId() {
      return (
        this.modelId ||
        (this.view && this.view.effectiveTtsModelId) ||
        this.fallbackModelId ||
        (this.models[0] && this.models[0].id) ||
        ''
      );
    },
    effectiveVoiceId() {
      return (
        this.voiceId ||
        (this.modelId ? '' : (this.view && this.view.effectiveVoicePreset) || this.fallbackVoiceId) ||
        ''
      );
    },
    voiceOptions() {
      const list = this.voices.map((v) => ({ id: v.id, title: v.title || v.id }));
      const current = String(this.voiceId || '').trim();
      if (current && !list.some((o) => o.id === current)) {
        list.unshift({ id: current, title: `${current} (custom)` });
      }
      return list;
    },
    effectiveModelLabel() {
      const id = this.effectiveModelId;
      if (!id) return '';
      const row = this.models.find((m) => m.id === id);
      return (row && (row.displayName || row.id)) || id;
    },
    agentDefaultLabel() {
      if (this.hasOverride) return this.L.usingOverride;
      if (this.effectiveModelLabel) {
        return `${this.L.agentDefault}: ${this.effectiveModelLabel}`;
      }
      return this.L.subscriptionDefault;
    },
  },
  watch: {
    open(val) {
      if (val) void this.load();
      else this.stopTestAudio();
    },
    modelId() {
      void this.refreshVoices();
    },
  },
  beforeDestroy() {
    this.stopTestAudio();
  },
  beforeUnmount() {
    this.stopTestAudio();
  },
  methods: {
    stopTestAudio() {
      if (!this.testAudio) return;
      try {
        this.testAudio.pause();
        this.testAudio.src = '';
      } catch (_) {
        /* ignore */
      }
      this.testAudio = null;
    },
    async load() {
      if (!this.commandClient) return;
      this.loading = true;
      this.loadError = null;
      this.actionError = null;
      this.notice = null;
      try {
        const [view, models] = await Promise.all([
          this.agentId
            ? getContactTts(this.commandClient, {
                agentId: this.agentId,
                virtualAgentId: this.virtualAgentId,
              }).catch(() => null)
            : Promise.resolve(null),
          listAudioModels(this.commandClient, 'tts').catch(() => []),
        ]);
        this.view = view;
        this.models = models;
        this.modelId = (view && view.ttsModelId) || '';
        this.voiceId = (view && view.ttsVoicePreset) || '';
      } catch (err) {
        this.loadError = err instanceof Error ? err.message : String(err);
      } finally {
        this.loading = false;
      }
    },
    async refreshVoices() {
      if (!this.commandClient || !this.effectiveModelId) {
        this.voices = [];
        return;
      }
      try {
        const listed = await listTtsVoices(this.commandClient, { modelId: this.effectiveModelId });
        this.voices = listed.voices;
      } catch (_) {
        this.voices = [];
      }
    },
    async save() {
      if (!this.commandClient || !this.agentId) return;
      this.saving = true;
      this.actionError = null;
      this.notice = null;
      try {
        const next = this.modelId
          ? await setContactTts(this.commandClient, {
              agentId: this.agentId,
              ttsModelId: this.modelId,
              ttsVoicePreset: this.voiceId.trim() || null,
              virtualAgentId: this.virtualAgentId,
            })
          : await clearContactTts(this.commandClient, {
              agentId: this.agentId,
              virtualAgentId: this.virtualAgentId,
            });
        this.view = next;
        this.modelId = (next && next.ttsModelId) || '';
        this.voiceId = (next && next.ttsVoicePreset) || '';
        this.notice = this.modelId ? this.L.voiceSaved : this.L.resetToDefault;
        this.$emit('changed');
      } catch (err) {
        this.actionError = err instanceof Error ? err.message : String(err);
      } finally {
        this.saving = false;
      }
    },
    async reset() {
      if (!this.commandClient || !this.agentId) return;
      this.saving = true;
      this.actionError = null;
      this.notice = null;
      try {
        const next = await clearContactTts(this.commandClient, {
          agentId: this.agentId,
          virtualAgentId: this.virtualAgentId,
        });
        this.view = next;
        this.modelId = '';
        this.voiceId = '';
        this.notice = this.L.resetToDefault;
        this.$emit('changed');
      } catch (err) {
        this.actionError = err instanceof Error ? err.message : String(err);
      } finally {
        this.saving = false;
      }
    },
    async testVoice() {
      if (!this.commandClient || !this.effectiveModelId) return;
      this.stopTestAudio();
      this.testing = true;
      this.actionError = null;
      this.notice = null;
      try {
        const result = await createAndPollTts(
          this.commandClient,
          {
            model: this.effectiveModelId,
            text: TEST_PHRASE,
            voice: this.effectiveVoiceId || undefined,
          },
          { intervalMs: 800, maxAttempts: 60 },
        );
        if (!result.ok) {
          this.actionError = result.errorMessage || this.L.testVoiceFailed;
          return;
        }
        this.testAudio = await playAudioUrl(result.audioUrl);
      } catch (err) {
        this.actionError = err instanceof Error ? err.message : this.L.testVoiceFailed;
      } finally {
        this.testing = false;
      }
    },
  },
};
</script>

<style scoped>
.nexus-voice-dialog__backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  background: rgba(0, 0, 0, 0.45);
}
.nexus-voice-dialog {
  width: min(420px, calc(100% - 32px));
  max-height: 85vh;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--nexus-border, #2a2f3d);
  background: var(--nexus-surface, #1a1d27);
  color: var(--nexus-text, #e8eaef);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
}
.nexus-voice-dialog__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nexus-voice-dialog__head strong {
  flex: 1;
  font-size: 14px;
}
.nexus-voice-dialog__close {
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.7;
}
.nexus-voice-dialog__close:hover {
  opacity: 1;
}
.nexus-voice-dialog__hint {
  margin: 0;
  font-size: 12px;
  opacity: 0.7;
}
.nexus-voice-dialog__error {
  margin: 0;
  font-size: 12px;
  color: #f2a1a1;
}
.nexus-voice-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}
.nexus-voice-dialog__select {
  width: 100%;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid var(--nexus-border, #2a2f3d);
  background: var(--nexus-surface, #1a1d27);
  color: inherit;
  font: inherit;
}
.nexus-voice-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}
</style>
