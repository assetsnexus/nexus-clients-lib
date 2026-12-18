<template>
  <div class="md-live-editor" :class="{ 'md-live-editor--disabled': disabled }">
    <div class="md-live-editor__modes">
      <button
        v-for="m in modes"
        :key="m"
        type="button"
        class="md-live-editor__mode"
        :class="{ active: mode === m }"
        :disabled="disabled"
        @click="mode = m"
      >{{ modeLabel(m) }}</button>
    </div>
    <div class="md-live-editor__body" :class="'md-live-editor__body--' + mode">
      <textarea
        v-if="mode === 'source' || mode === 'live'"
        class="md-live-editor__source form-control"
        :value="value"
        :placeholder="placeholder"
        :disabled="disabled"
        :rows="rows"
        @input="onInput"
      />
      <div
        v-if="mode === 'preview' || mode === 'live'"
        class="md-live-editor__preview"
        v-html="html"
      />
    </div>
  </div>
</template>

<script>
import { renderSafeMarkdown } from '@nexus/notes-core'

export default {
  name: 'MarkdownLiveEditor',
  props: {
    value: { type: String, default: '' },
    placeholder: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
    rows: { type: Number, default: 12 },
    initialMode: {
      type: String,
      default: 'live',
      validator: (v) => ['live', 'source', 'preview'].includes(v),
    },
  },
  data() {
    return {
      mode: this.initialMode,
      modes: ['live', 'source', 'preview'],
    }
  },
  computed: {
    html() {
      return renderSafeMarkdown(this.value)
    },
  },
  methods: {
    modeLabel(m) {
      if (m === 'live') return 'Live'
      if (m === 'source') return 'Source'
      return 'Preview'
    },
    onInput(e) {
      this.$emit('input', e.target.value)
    },
  },
}
</script>

<style scoped>
.md-live-editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
}
.md-live-editor__modes {
  display: flex;
  gap: 4px;
}
.md-live-editor__mode {
  border: 1px solid #ddd;
  background: #f5f5f5;
  border-radius: 6px;
  padding: 3px 10px;
  font-size: 11px;
  cursor: pointer;
}
.md-live-editor__mode.active {
  background: #51cbce;
  border-color: #51cbce;
  color: #fff;
}
.md-live-editor__body {
  display: grid;
  gap: 8px;
  min-height: 160px;
}
.md-live-editor__body--live {
  grid-template-columns: 1fr 1fr;
}
.md-live-editor__body--source,
.md-live-editor__body--preview {
  grid-template-columns: 1fr;
}
.md-live-editor__source {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  min-height: 160px;
  resize: vertical;
}
.md-live-editor__preview {
  border: 1px solid #e5e5e5;
  border-radius: 4px;
  padding: 10px 12px;
  background: #fff;
  overflow: auto;
  min-height: 160px;
  font-size: 13px;
  line-height: 1.5;
}
.md-live-editor__preview ::v-deep p {
  margin: 0 0 0.6em;
}
.md-live-editor__preview ::v-deep pre {
  background: #f4f4f4;
  padding: 8px;
  border-radius: 4px;
  overflow: auto;
}
.md-live-editor__preview ::v-deep code {
  font-size: 0.92em;
}
.md-live-editor--disabled {
  opacity: 0.7;
  pointer-events: none;
}
@media (max-width: 720px) {
  .md-live-editor__body--live {
    grid-template-columns: 1fr;
  }
}
</style>
