<template>
  <div class="nexus-work-draft-queue">
    <div v-if="!queue.length" class="nexus-work-draft-queue--empty">
      {{ emptyLabel || 'No drafts awaiting review' }}
    </div>
    <ul v-else>
      <li v-for="item in queue" :key="item.id" class="nexus-work-draft-queue__row">
        <span class="nexus-work-draft-queue__kind">{{ item.targetKind }}</span>
        <span class="nexus-work-draft-queue__author">{{ item.authorLabel }}</span>
        <span class="nexus-work-draft-queue__status">{{ item.statusLabel }}</span>
        <span class="nexus-work-draft-queue__actions">
          <button v-if="onApprove" type="button" @click="onApprove(item.id)">Approve</button>
          <button v-if="onApply" type="button" @click="onApply(item.id)">Apply</button>
          <button v-if="onDiscard" type="button" @click="onDiscard(item.id)">Discard</button>
        </span>
      </li>
    </ul>
  </div>
</template>

<script>
import { buildReviewQueue } from '@nexus/work-core'

export default {
  name: 'DraftReviewQueue',
  props: {
    drafts: { type: Array, default: () => [] },
    onApprove: { type: Function, default: undefined },
    onApply: { type: Function, default: undefined },
    onDiscard: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
  computed: {
    queue() {
      return buildReviewQueue(this.drafts)
    },
  },
}
</script>
