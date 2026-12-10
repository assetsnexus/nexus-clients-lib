<template>
  <div class="nexus-work-history">
    <div v-if="!events.length" class="nexus-work-history--empty">{{ emptyLabel || 'No history' }}</div>
    <ul v-else>
      <li v-for="e in events" :key="e.id" class="nexus-work-history__row">
        <span class="nexus-work-history__action">{{ e.action }}</span>
        <span class="nexus-work-history__actor">{{ editorRefLabel(e.editorRef) }}</span>
        <span v-if="e.note" class="nexus-work-history__note">{{ e.note }}</span>
        <span v-if="e.createdAt" class="nexus-work-history__at">{{ e.createdAt }}</span>
      </li>
    </ul>
  </div>
</template>

<script>
import { editorRefLabel } from '@nexus/work-core'

export default {
  name: 'WorkHistory',
  props: {
    events: { type: Array, default: () => [] },
    emptyLabel: { type: String, default: undefined },
  },
  methods: { editorRefLabel },
}
</script>
