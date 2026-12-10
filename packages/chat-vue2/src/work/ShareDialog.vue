<template>
  <div v-if="open" class="nexus-work-share-dialog" role="dialog" aria-modal="true" aria-label="Share">
    <div class="nexus-work-share-dialog__panel">
      <h3 class="nexus-work-share-dialog__title">Share this {{ targetKind }}</h3>

      <label class="nexus-work-field">
        <span>Share with</span>
        <select v-model="kind">
          <option v-for="o in targetOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </label>

      <label class="nexus-work-field">
        <span>Target id</span>
        <input v-model="targetIdValue" type="text" placeholder="org / user / team / agent id" />
      </label>

      <label class="nexus-work-field">
        <span>Access</span>
        <select v-model="access">
          <option v-for="a in accessOptions" :key="a.value" :value="a.value">{{ a.label }}</option>
        </select>
      </label>

      <label class="nexus-work-field">
        <span>AI access</span>
        <select v-model="aiAccess">
          <option v-for="a in aiOptions" :key="a.value" :value="a.value">{{ a.label }}</option>
        </select>
      </label>

      <label class="nexus-work-field">
        <span>Region (optional — federated share)</span>
        <input v-model="regionId" type="text" placeholder="e.g. eu-west" />
      </label>
      <p v-if="regionId.trim()" class="nexus-work-share-dialog__hint">
        This share is federated and stays pending until that region accepts it.
      </p>

      <div v-if="error" class="nexus-work-share-dialog__error">{{ error }}</div>

      <div class="nexus-work-share-dialog__actions">
        <button type="button" :disabled="submitting" @click="$emit('close')">Cancel</button>
        <button type="button" :disabled="!canSubmit" @click="submit">
          {{ submitting ? 'Sharing…' : 'Share' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script>
import { shareTargetOptions } from '@nexus/work-core'

export default {
  name: 'ShareDialog',
  props: {
    open: { type: Boolean, default: false },
    targetKind: { type: String, required: true },
    targetId: { type: String, default: '' },
    submitting: { type: Boolean, default: false },
    error: { type: String, default: null },
  },
  data() {
    return {
      kind: 'org',
      targetIdValue: '',
      access: 'read',
      aiAccess: 'none',
      regionId: '',
      targetOptions: shareTargetOptions(),
      accessOptions: [
        { value: 'read', label: 'Can view' },
        { value: 'comment', label: 'Can comment' },
        { value: 'write', label: 'Can edit' },
      ],
      aiOptions: [
        { value: 'none', label: 'No AI access' },
        { value: 'read', label: 'AI may read' },
        { value: 'read_write', label: 'AI may read and write' },
      ],
    }
  },
  computed: {
    canSubmit() {
      return !this.submitting && !!this.targetIdValue.trim()
    },
  },
  watch: {
    open: {
      immediate: true,
      handler(open) {
        if (open) this.reset()
      },
    },
  },
  methods: {
    reset() {
      this.kind = 'org'
      this.targetIdValue = ''
      this.access = 'read'
      this.aiAccess = 'none'
      this.regionId = ''
    },
    submit() {
      if (!this.canSubmit) return
      this.$emit('submit', {
        targetKind: this.targetKind,
        targetId: this.targetId,
        target: {
          kind: this.kind,
          id: this.targetIdValue.trim(),
          ...(this.regionId.trim() ? { regionId: this.regionId.trim() } : {}),
        },
        access: this.access,
        aiAccess: this.aiAccess,
      })
    },
  },
}
</script>
