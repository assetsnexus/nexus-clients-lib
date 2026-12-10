<template>
  <span v-if="label" class="nexus-work-badge nexus-work-badge--federated" :title="label">{{ label }}</span>
</template>

<script>
import { federationBadge } from '@nexus/work-core'

export default {
  name: 'FederationBadge',
  props: { share: { type: Object, default: null } },
  computed: {
    label() {
      return federationBadge(this.share)
    },
  },
}
</script>
