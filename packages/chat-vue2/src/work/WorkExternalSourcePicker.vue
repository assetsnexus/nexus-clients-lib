<template>
  <div class="nexus-work-external-picker">
    <label class="nexus-work-field">
      <span>External source</span>
      <select :value="sourceKey" :disabled="disabled" @change="onSourceChange">
        <option v-if="!sources.length" value="">No sources available</option>
        <option v-for="s in sources" :key="`${s.providerId}:${s.slug}`" :value="`${s.providerId}:${s.slug}`">
          {{ s.label || s.slug }}
        </option>
      </select>
    </label>

    <label class="nexus-work-field">
      <span>Mode</span>
      <select :value="currentMode" :disabled="disabled" @change="onModeChange">
        <option v-for="m in modes" :key="m.value" :value="m.value">{{ m.label }}</option>
      </select>
    </label>
  </div>
</template>

<script>
export default {
  name: 'WorkExternalSourcePicker',
  props: {
    sources: { type: Array, default: () => [] },
    value: { type: Object, default: null },
    onChange: { type: Function, default: undefined },
    disabled: { type: Boolean, default: false },
  },
  data() {
    return {
      modes: [
        { value: 'transparent', label: 'Transparent (live, no local copy)' },
        { value: 'ref', label: 'Reference (local handle)' },
        { value: 'mirror', label: 'Mirror (synced copy)' },
      ],
    }
  },
  computed: {
    current() {
      if (this.value) return this.value
      return this.sources[0] ? { ...this.sources[0], mode: 'transparent' } : null
    },
    sourceKey() {
      return this.current ? `${this.current.providerId}:${this.current.slug}` : ''
    },
    currentMode() {
      return (this.current && this.current.mode) || 'transparent'
    },
  },
  methods: {
    onSourceChange(e) {
      if (!this.current || !this.onChange) return
      const [providerId, slug] = e.target.value.split(':')
      this.onChange({ ...this.current, providerId, slug })
    },
    onModeChange(e) {
      if (!this.current || !this.onChange) return
      this.onChange({ ...this.current, mode: e.target.value })
    },
  },
}
</script>
