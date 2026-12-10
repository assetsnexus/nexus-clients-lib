<template>
  <div class="nexus-work-project-settings">
    <section class="nexus-work-project-settings__agents">
      <div class="nexus-work-project-settings__head">
        <h4>Agents</h4>
        <button type="button" @click="assignOpen = true">+ Add agent</button>
      </div>
      <p v-if="!agents.length" class="nexus-work-project-settings__empty">No agents assigned yet.</p>
      <ul v-else class="nexus-work-project-settings__agent-list">
        <li v-for="a in agents" :key="a.id" class="nexus-work-project-settings__agent">
          <span class="nexus-work-project-settings__agent-name">{{ a.agentName }}</span>
          <work-agent-role-badge v-if="a.role" :role="{ role: a.role }" />
          <span class="nexus-work-project-settings__agent-rights">{{ rightsLabel(a.rights) }}</span>
          <work-automation-status-badge :automation="{ status: a.status }" />
          <button type="button" @click="$emit('remove-agent', a.id)">Remove</button>
        </li>
      </ul>
    </section>

    <section class="nexus-work-project-settings__automation">
      <h4>Automations <work-automation-status-badge :automation="automation" /></h4>
      <label class="nexus-work-field">
        <span>Recap frequency</span>
        <select :value="frequencyValue(automation && automation.recap)" @change="setFrequency('recap', $event.target.value)">
          <option v-for="f in frequencies" :key="f.value" :value="f.value">{{ f.label }}</option>
        </select>
      </label>
      <label class="nexus-work-field">
        <span>Report frequency</span>
        <select :value="frequencyValue(automation && automation.report)" @change="setFrequency('report', $event.target.value)">
          <option v-for="f in frequencies" :key="f.value" :value="f.value">{{ f.label }}</option>
        </select>
      </label>
      <label class="nexus-work-field nexus-work-field--inline">
        <input type="checkbox" :checked="!!(automation && automation.paused)" @change="togglePaused" />
        <span>Pause all agent automations on this project</span>
      </label>
    </section>

    <work-scrum-settings-panel :config="scrum" :saving="saving" @save="$emit('update-scrum', $event)" />

    <div v-if="error" class="nexus-work-project-settings__error">{{ error }}</div>

    <work-agent-assign-dialog
      :open="assignOpen"
      target-kind="project"
      target-id=""
      :agents="assignableAgents"
      :roles="roles"
      :threads="threads"
      :visible-conversation-ids="visibleConversationIds"
      :submitting="saving"
      :error="assignError"
      @submit="onAssign"
      @close="assignOpen = false"
    />
  </div>
</template>

<script>
import { rightsLabel } from '@nexus/work-core'
import WorkAgentAssignDialog from './WorkAgentAssignDialog.vue'
import WorkScrumSettingsPanel from './WorkScrumSettingsPanel.vue'
import WorkAgentRoleBadge from './WorkAgentRoleBadge.vue'
import WorkAutomationStatusBadge from './WorkAutomationStatusBadge.vue'

export default {
  name: 'WorkProjectSettingsPanel',
  components: { WorkAgentAssignDialog, WorkScrumSettingsPanel, WorkAgentRoleBadge, WorkAutomationStatusBadge },
  props: {
    agents: { type: Array, default: () => [] },
    automation: { type: Object, default: null },
    scrum: { type: Object, default: null },
    assignableAgents: { type: Array, default: () => [] },
    roles: { type: Array, default: () => [] },
    threads: { type: Array, default: () => [] },
    visibleConversationIds: { type: Array, default: null },
    saving: { type: Boolean, default: false },
    error: { type: String, default: null },
  },
  data() {
    return {
      assignOpen: false,
      assignError: null,
      frequencies: [
        { value: 'off', label: 'Off' },
        { value: 'daily', label: 'Daily' },
        { value: 'weekly', label: 'Weekly' },
      ],
    }
  },
  methods: {
    rightsLabel,
    frequencyValue(entry) {
      return entry && (entry.kind === 'daily' || entry.kind === 'weekly') ? entry.kind : 'off'
    },
    setFrequency(field, value) {
      const next = { ...(this.automation || {}) }
      if (value === 'off') delete next[field]
      else next[field] = { kind: value, hour: 9 }
      this.$emit('update-automation', next)
    },
    togglePaused() {
      this.$emit('update-automation', { ...(this.automation || {}), paused: !(this.automation && this.automation.paused) })
    },
    onAssign(draft) {
      this.assignError = null
      this.$emit('assign-agent', draft)
      this.assignOpen = false
    },
  },
}
</script>
