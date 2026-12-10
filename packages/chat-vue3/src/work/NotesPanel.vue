<template>
  <div class="nexus-work-notes">
    <div v-if="!notes.length" class="nexus-work-notes--empty">{{ emptyLabel || 'No notes' }}</div>
    <ul v-else>
      <li v-for="n in notes" :key="n.id" class="nexus-work-notes__row">
        <span
          class="nexus-work-notes__title"
          :style="{ cursor: onOpen ? 'pointer' : undefined }"
          @click="onOpen && onOpen(n.id)"
        >{{ n.title }}</span>
        <span class="nexus-work-notes__type">{{ n.noteType || 'note' }}</span>
        <span :class="['nexus-work-notes__lifecycle', `nexus-work-notes__lifecycle--${n.lifecycle || 'fresh'}`]">{{ n.lifecycle || 'fresh' }}</span>
        <span class="nexus-work-notes__priority">{{ n.priority || 'normal' }}</span>
        <span v-if="n.agentFacing" class="nexus-work-notes__agent">agent-facing</span>
        <span v-if="n.tags && n.tags.length" class="nexus-work-notes__tags">{{ n.tags.join(', ') }}</span>
        <button v-if="onMine && n.lifecycle !== 'mined'" type="button" @click="onMine(n.id)">Mine</button>
      </li>
    </ul>
  </div>
</template>

<script>
export default {
  name: 'NotesPanel',
  props: {
    notes: { type: Array, default: () => [] },
    onOpen: { type: Function, default: undefined },
    onMine: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
}
</script>
