<template>
  <span :class="['nexus-work-role-badge', `nexus-work-role-badge--${tone}`]" :title="label">{{ label }}</span>
</template>

<script>
import { agentRoleLabel, agentRoleTone } from '@nexus/work-core'

export default {
  name: 'WorkAgentRoleBadge',
  props: { role: { type: Object, default: null } },
  computed: {
    label() {
      return agentRoleLabel(this.role)
    },
    tone() {
      return agentRoleTone(this.role)
    },
  },
}
</script>
