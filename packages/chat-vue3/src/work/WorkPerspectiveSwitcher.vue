<template>
  <div class="nexus-work-perspective-switcher" role="tablist">
    <button
      v-for="o in options"
      :key="o.id"
      type="button"
      role="tab"
      :aria-selected="o.id === value"
      :class="['nexus-work-perspective-switcher__tab', { 'nexus-work-perspective-switcher__tab--active': o.id === value }]"
      @click="$emit('change', o.id)"
    >{{ o.label }}</button>
  </div>
</template>

<script>
export default {
  name: 'WorkPerspectiveSwitcher',
  props: {
    value: { type: String, required: true },
    options: { type: Array, default: () => [] },
  },
}
</script>
