<template>
  <span v-if="binding && binding.externalSource && binding.externalSource.slug" class="nexus-work-external-badge" :title="`${binding.externalSource.slug} · ${mode}`">
    <span class="nexus-work-external-badge__source">{{ binding.externalSource.slug }}</span>
    <span :class="['nexus-work-external-badge__mode', `nexus-work-external-badge__mode--${mode}`]">{{ mode }}</span>
    <a
      v-if="binding.externalUrl"
      class="nexus-work-external-badge__link"
      :href="binding.externalUrl"
      target="_blank"
      rel="noreferrer noopener"
    >Open</a>
  </span>
</template>

<script>
export default {
  name: 'WorkExternalBindingBadge',
  props: {
    binding: { type: Object, default: null },
  },
  computed: {
    mode() {
      return (this.binding && this.binding.mode) || 'transparent'
    },
  },
}
</script>
