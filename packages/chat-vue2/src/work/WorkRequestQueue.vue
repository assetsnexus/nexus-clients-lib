<template>
  <div class="nexus-work-request-queue">
    <div v-if="!requests.length" class="nexus-work-request-queue--empty">
      {{ emptyLabel || 'No pending requests' }}
    </div>
    <ul v-else>
      <li v-for="r in requests" :key="r.id" class="nexus-work-request-queue__row">
        <span class="nexus-work-request-queue__kind">{{ r.kind }}</span>
        <span class="nexus-work-request-queue__requester">{{ r.requesterLabel || '—' }}</span>
        <span class="nexus-work-request-queue__payload">{{ payloadPreview(r.payload) }}</span>
        <span class="nexus-work-request-queue__note">{{ r.note || '—' }}</span>
        <span class="nexus-work-request-queue__actions">
          <button v-if="onApprove" type="button" @click="onApprove(r.id)">Approve</button>
          <button v-if="onReject" type="button" @click="onReject(r.id)">Reject</button>
        </span>
      </li>
    </ul>
  </div>
</template>

<script>
export default {
  name: 'WorkRequestQueue',
  props: {
    requests: { type: Array, default: () => [] },
    onApprove: { type: Function, default: undefined },
    onReject: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
  methods: {
    payloadPreview(payload) {
      if (!payload) return '—'
      const keys = Object.keys(payload)
      return keys.length ? keys.map((k) => `${k}: ${String(payload[k]).slice(0, 40)}`).join(', ') : '—'
    },
  },
}
</script>
