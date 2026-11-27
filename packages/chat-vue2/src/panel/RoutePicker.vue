<template>
  <div class="nexus-route-picker">
    <span v-if="label" class="nexus-route-picker__label">{{ label }}</span>
    <select class="nexus-route-picker__select" :value="currentValue" @change="onChange">
      <option value="">{{ autoLabel }}</option>
      <option v-for="r in normalized" :key="r.url" :value="r.url">
        {{ labelFor(r) }}<template v-if="r.primary"> (primary)</template>
      </option>
    </select>
    <span v-if="activeUrl" class="nexus-route-picker__active" :title="activeUrl">
      active: {{ activeLabel }}
    </span>
  </div>
</template>

<script>
import { normalizeRoutes, routeLabel, resolvePin } from './route-picker.util'

export default {
  name: 'NexusRoutePicker',
  props: {
    /** `{ url, label?, active?, primary? }[]` */
    routes: { type: Array, default: () => [] },
    /** Pinned url, or null/'' for auto. */
    modelValue: { type: String, default: null },
    label: { type: String, default: 'Route' },
    autoLabel: { type: String, default: 'Auto (backend)' },
  },
  computed: {
    normalized() {
      return normalizeRoutes(this.routes)
    },
    currentValue() {
      return resolvePin(this.normalized, this.modelValue) || ''
    },
    activeUrl() {
      const a = this.normalized.find((r) => r.active)
      return a ? a.url : ''
    },
    activeLabel() {
      const a = this.normalized.find((r) => r.active)
      return a ? routeLabel(a) : ''
    },
  },
  methods: {
    labelFor(route) {
      return routeLabel(route)
    },
    onChange(event) {
      this.$emit('update:modelValue', event.target.value || null)
    },
  },
}
</script>

<style scoped>
.nexus-route-picker {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
}
.nexus-route-picker__label {
  color: #777;
}
.nexus-route-picker__select {
  font-size: 0.8rem;
  padding: 0.1rem 0.3rem;
}
.nexus-route-picker__active {
  color: #2e7d32;
  font-family: monospace;
}
</style>
