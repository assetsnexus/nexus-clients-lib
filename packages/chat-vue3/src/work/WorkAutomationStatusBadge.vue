<template>
  <span :class="['nexus-work-automation-badge', `nexus-work-automation-badge--${tone}`]" :title="label">{{ label }}</span>
</template>

<script>
import { automationStatusLabel, automationStatusTone } from '@nexus/work-core'

export default {
  name: 'WorkAutomationStatusBadge',
  props: { automation: { type: Object, default: null } },
  computed: {
    label() {
      return automationStatusLabel(this.automation)
    },
    tone() {
      return automationStatusTone(this.automation)
    },
  },
}
</script>
