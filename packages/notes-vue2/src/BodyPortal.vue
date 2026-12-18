<template>
  <div class="anx-body-portal">
    <slot />
  </div>
</template>

<script>
/**
 * Moves its root DOM node to document.body so overlays escape ancestors that
 * create a containing block (e.g. backdrop-filter on the taskbar).
 */
export default {
  name: 'BodyPortal',
  mounted() {
    if (typeof document === 'undefined') return
    document.body.appendChild(this.$el)
  },
  beforeDestroy() {
    if (this.$el && this.$el.parentNode) {
      this.$el.parentNode.removeChild(this.$el)
    }
  },
}
</script>
