<template>
  <div v-if="open" class="nexus-work-assign-dialog" role="dialog" aria-modal="true" aria-label="Assign an agent">
    <div class="nexus-work-assign-dialog__panel">
      <h3 class="nexus-work-assign-dialog__title">Assign an agent</h3>

      <label class="nexus-work-field">
        <span>Agent</span>
        <select v-model="aiEmployeeId">
          <option value="">Select an agent…</option>
          <option v-for="a in agents" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select>
      </label>

      <label class="nexus-work-field">
        <span>Mode</span>
        <select v-model="mode">
          <option v-for="m in modes" :key="m.value" :value="m.value">{{ m.label }}</option>
        </select>
      </label>

      <label class="nexus-work-field">
        <span>Role</span>
        <select v-model="role">
          <option value="">No specific role</option>
          <option v-for="r in roles" :key="r.id" :value="r.id">{{ r.label }}</option>
          <option :value="customRoleValue">Custom role…</option>
        </select>
      </label>
      <label v-if="role === customRoleValue" class="nexus-work-field">
        <span>Custom role name</span>
        <input v-model="customRole" type="text" placeholder="e.g. Release coordinator" />
      </label>

      <label class="nexus-work-field">
        <span>Rights</span>
        <select v-model="rights">
          <option v-for="r in rightsOptions" :key="r.value" :value="r.value">{{ r.label }}</option>
        </select>
      </label>

      <label class="nexus-work-field">
        <span>Notify on</span>
        <select v-model="threadKind">
          <option value="default">Default notification channel</option>
          <option value="latest_conversation_with_me">Latest conversation with me</option>
          <option value="conversation">Specific conversation…</option>
        </select>
      </label>
      <label v-if="threadKind === 'conversation'" class="nexus-work-field">
        <span>Conversation</span>
        <select v-model="conversationId">
          <option value="">Select a conversation…</option>
          <option v-for="t in visibleThreads" :key="t.id" :value="t.id">{{ t.title || t.id }}</option>
        </select>
      </label>

      <label class="nexus-work-field">
        <span>Notify channel</span>
        <select v-model="notifyChannel">
          <option v-for="c in notifyChannels" :key="c.value" :value="c.value">{{ c.label }}</option>
        </select>
      </label>

      <label class="nexus-work-field">
        <span>Instruction</span>
        <textarea v-model="instructionPrompt" rows="3" placeholder="What should this agent do on this work?" />
      </label>

      <div v-if="error" class="nexus-work-assign-dialog__error">{{ error }}</div>

      <div class="nexus-work-assign-dialog__actions">
        <button type="button" :disabled="submitting" @click="$emit('close')">Cancel</button>
        <button type="button" :disabled="!canSubmit" @click="submit">
          {{ submitting ? 'Assigning…' : 'Assign' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script>
import { filterVisibleThreads, rightsLabel } from '@nexus/work-core'

const CUSTOM_ROLE = '__custom__'

export default {
  name: 'WorkAgentAssignDialog',
  props: {
    open: { type: Boolean, default: false },
    targetKind: { type: String, required: true },
    targetId: { type: String, default: '' },
    agents: { type: Array, default: () => [] },
    roles: { type: Array, default: () => [] },
    threads: { type: Array, default: () => [] },
    visibleConversationIds: { type: Array, default: null },
    initial: { type: Object, default: null },
    submitting: { type: Boolean, default: false },
    error: { type: String, default: null },
  },
  data() {
    return {
      aiEmployeeId: '',
      mode: 'assignment',
      role: '',
      customRole: '',
      rights: 'draft',
      threadKind: 'default',
      conversationId: '',
      instructionPrompt: '',
      notifyChannel: 'default',
      customRoleValue: CUSTOM_ROLE,
      modes: [
        { value: 'assignment', label: 'Assignment (standing thread)' },
        { value: 'follow', label: 'Follow (notifications only)' },
        { value: 'assignee', label: 'Default assignee' },
      ],
      rightsOptions: ['read_only', 'draft', 'submit'].map((r) => ({ value: r, label: rightsLabel(r) })),
      notifyChannels: [
        { value: 'default', label: 'Default notification channel' },
        { value: 'latest_conversation_with_me', label: 'Latest conversation with me' },
        { value: 'dm', label: 'Direct message' },
      ],
    }
  },
  computed: {
    visibleThreads() {
      return filterVisibleThreads(this.threads, this.visibleConversationIds)
    },
    resolvedRole() {
      return this.role === CUSTOM_ROLE ? this.customRole.trim() : this.role
    },
    canSubmit() {
      return (
        !this.submitting &&
        !!this.aiEmployeeId &&
        (this.threadKind !== 'conversation' || !!this.conversationId)
      )
    },
  },
  watch: {
    open: {
      immediate: true,
      handler(open) {
        if (open) this.reset()
      },
    },
  },
  methods: {
    reset() {
      const init = this.initial || {}
      this.aiEmployeeId = init.aiEmployeeId || (this.agents[0] && this.agents[0].id) || ''
      this.mode = init.mode || 'assignment'
      this.role = init.role || ''
      this.customRole = ''
      this.rights = init.rights || 'draft'
      this.threadKind = (init.threadTarget && init.threadTarget.kind) || 'default'
      this.conversationId =
        init.threadTarget && init.threadTarget.kind === 'conversation'
          ? init.threadTarget.conversationId
          : ''
      this.instructionPrompt = init.instructionPrompt || ''
      this.notifyChannel = init.notifyChannel || 'default'
    },
    submit() {
      if (!this.canSubmit) return
      const threadTarget =
        this.threadKind === 'conversation'
          ? { kind: 'conversation', conversationId: this.conversationId }
          : { kind: this.threadKind }
      this.$emit('submit', {
        targetKind: this.targetKind,
        targetId: this.targetId,
        aiEmployeeId: this.aiEmployeeId,
        mode: this.mode,
        role: this.resolvedRole || undefined,
        instructionPrompt: this.instructionPrompt.trim() || undefined,
        rights: this.rights,
        threadTarget,
        notifyChannel: this.notifyChannel,
      })
    },
  },
}
</script>
