<template>
  <span
    v-if="badge"
    :class="['nexus-work-badge', `nexus-work-badge--${badge.tone}`]"
    :title="badge.label"
  >{{ badge.label }}</span>
</template>

<script>
import { provenanceBadge } from '@nexus/work-core'

export default {
  name: 'ProvenanceBadge',
  props: { provenance: { type: Object, default: null } },
  computed: {
    badge() {
      return provenanceBadge(this.provenance)
    },
  },
}
</script>
