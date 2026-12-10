<template>
  <span
    :class="['nexus-work-badge', `nexus-work-badge--${badge.tone}`]"
    :title="badge.label"
  >{{ badge.label }}</span>
</template>

<script>
import { editorRefBadge } from '@nexus/work-core'

export default {
  name: 'EditorRefBadge',
  props: { editorRef: { type: Object, default: null } },
  computed: {
    badge() {
      return editorRefBadge(this.editorRef)
    },
  },
}
</script>
