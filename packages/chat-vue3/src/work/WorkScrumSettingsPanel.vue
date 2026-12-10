<template>
  <section class="nexus-work-scrum">
    <h4 class="nexus-work-scrum__title">Scrum</h4>

    <div class="nexus-work-scrum__ceremonies">
      <div class="nexus-work-scrum__ceremonies-head">
        <span>Ceremonies</span>
        <button type="button" @click="addCeremony">+ Add ceremony</button>
      </div>
      <p v-if="!ceremonies.length" class="nexus-work-scrum__empty">No ceremonies yet.</p>
      <ul v-else class="nexus-work-scrum__list">
        <li v-for="(c, i) in ceremonies" :key="i" class="nexus-work-scrum__row">
          <select :value="c.kind" @change="updateCeremony(i, { kind: $event.target.value })">
            <option v-for="k in ceremonyKinds" :key="k.value" :value="k.value">{{ k.label }}</option>
          </select>
          <select
            v-if="c.kind === 'weekly'"
            :value="c.dayOfWeek == null ? 1 : c.dayOfWeek"
            @change="updateCeremony(i, { dayOfWeek: Number($event.target.value) })"
          >
            <option v-for="(d, idx) in weekdays" :key="d" :value="idx">{{ d }}</option>
          </select>
          <input
            type="number"
            min="0"
            max="23"
            :value="c.hour == null ? 9 : c.hour"
            aria-label="Hour (UTC)"
            @input="updateCeremony(i, { hour: Number($event.target.value) })"
          />
          <button type="button" @click="removeCeremony(i)">Remove</button>
        </li>
      </ul>
    </div>

    <label class="nexus-work-field">
      <span>Meeting provider</span>
      <select v-model="meetingProvider">
        <option v-for="p in providers" :key="p.value" :value="p.value">{{ p.label }}</option>
      </select>
    </label>

    <label class="nexus-work-field">
      <span>Calendar id (optional)</span>
      <input v-model="calendarId" type="text" placeholder="Calendar to schedule ceremonies on" />
    </label>

    <label class="nexus-work-field">
      <span>Ticket update deadline (hours before)</span>
      <input v-model="updateDeadlineHours" type="number" min="1" />
    </label>

    <label class="nexus-work-field nexus-work-field--inline">
      <input v-model="agentSelfInvite" type="checkbox" />
      <span>Agent joins the meeting as a participant</span>
    </label>

    <div v-if="error" class="nexus-work-scrum__error">{{ error }}</div>

    <div class="nexus-work-scrum__actions">
      <button type="button" :disabled="saving" @click="save">
        {{ saving ? 'Saving…' : 'Save scrum settings' }}
      </button>
    </div>
  </section>
</template>

<script>
export default {
  name: 'WorkScrumSettingsPanel',
  props: {
    config: { type: Object, default: null },
    saving: { type: Boolean, default: false },
    error: { type: String, default: null },
  },
  data() {
    return {
      ceremonies: [],
      meetingProvider: 'nexus_room',
      calendarId: '',
      updateDeadlineHours: '24',
      agentSelfInvite: true,
      providers: [
        { value: 'nexus_room', label: 'Nexus room' },
        { value: 'zoom', label: 'Zoom' },
        { value: 'teams', label: 'Microsoft Teams' },
        { value: 'google_meet', label: 'Google Meet' },
        { value: 'webex', label: 'Webex' },
        { value: 'custom', label: 'Custom URL' },
      ],
      ceremonyKinds: [
        { value: 'daily', label: 'Daily standup' },
        { value: 'weekly', label: 'Weekly' },
        { value: 'custom', label: 'Custom' },
      ],
      weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    }
  },
  watch: {
    config: {
      immediate: true,
      handler(cfg) {
        const c = cfg || {}
        this.ceremonies = (c.ceremonies || []).map((x) => ({ ...x }))
        this.meetingProvider = c.meetingProvider || 'nexus_room'
        this.calendarId = c.calendarId || ''
        this.updateDeadlineHours = String(c.updateDeadlineHours == null ? 24 : c.updateDeadlineHours)
        this.agentSelfInvite = c.agentSelfInvite !== false
      },
    },
  },
  methods: {
    updateCeremony(index, patch) {
      this.ceremonies = this.ceremonies.map((c, i) => (i === index ? { ...c, ...patch } : c))
    },
    addCeremony() {
      this.ceremonies = [...this.ceremonies, { kind: 'weekly', hour: 9, dayOfWeek: 1 }]
    },
    removeCeremony(index) {
      this.ceremonies = this.ceremonies.filter((_, i) => i !== index)
    },
    save() {
      const hours = Number(this.updateDeadlineHours)
      this.$emit('save', {
        ceremonies: this.ceremonies,
        meetingProvider: this.meetingProvider,
        calendarId: this.calendarId.trim() || undefined,
        updateDeadlineHours: Number.isFinite(hours) && hours > 0 ? Math.floor(hours) : undefined,
        agentSelfInvite: this.agentSelfInvite,
      })
    },
  },
}
</script>
