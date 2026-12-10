<template>
  <div class="nexus-work-task-detail">
    <header class="nexus-work-task-detail__header">
      <h3 class="nexus-work-task-detail__title">{{ task.title }}</h3>
      <span :class="['nexus-work-task-detail__status', `nexus-work-task-detail__status--${task.status || 'open'}`]">{{ statusLabel(task.status) }}</span>
      <span class="nexus-work-task-detail__priority">{{ priorityLabel(task.priority) }}</span>
      <provenance-badge :provenance="task.provenance" />
      <editor-ref-badge :editor-ref="task.editorRef" />
    </header>

    <p v-if="task.description" class="nexus-work-task-detail__description">{{ task.description }}</p>

    <div class="nexus-work-task-detail__meta">
      <span v-if="task.assignedUserId || task.assignedAiEmployeeId" class="nexus-work-task-detail__assignee">
        Assigned: {{ task.assignedAiEmployeeId ? 'agent' : 'member' }}
      </span>
      <span v-if="task.dueDate" class="nexus-work-task-detail__due">Due {{ task.dueDate }}</span>
      <visibility-picker v-if="onSetVisibility" :value="task.visibility" @change="onSetVisibility" />
      <button v-if="onWatch || onUnwatch" type="button" @click="toggleWatch">
        {{ watching ? 'Unwatch' : 'Watch' }}
      </button>
    </div>

    <ul v-if="task.links && task.links.length" class="nexus-work-task-detail__links">
      <li v-for="l in task.links" :key="`${l.entityType}:${l.entityId}`">
        {{ l.label || `${l.entityType} ${l.entityId}` }}
      </li>
    </ul>

    <section class="nexus-work-task-detail__comments">
      <h4>Comments</h4>
      <p v-if="!comments.length" class="nexus-work-task-detail__empty">No comments yet.</p>
      <ul v-else>
        <li v-for="c in comments" :key="c.id" class="nexus-work-task-detail__comment">
          <span class="nexus-work-task-detail__comment-author">{{ c.authorLabel || 'Member' }}</span>
          <span class="nexus-work-task-detail__comment-body">{{ c.body }}</span>
        </li>
      </ul>
      <div v-if="onAddComment" class="nexus-work-task-detail__add-comment">
        <textarea v-model="draft" rows="2" placeholder="Add a comment…" />
        <button type="button" :disabled="!draft.trim()" @click="submitComment">Comment</button>
      </div>
    </section>

    <section class="nexus-work-task-detail__history">
      <h4>History</h4>
      <work-history :events="history" />
    </section>
  </div>
</template>

<script>
import { priorityLabel, statusLabel } from '@nexus/work-core'
import ProvenanceBadge from './ProvenanceBadge.vue'
import EditorRefBadge from './EditorRefBadge.vue'
import VisibilityPicker from './VisibilityPicker.vue'
import WorkHistory from './WorkHistory.vue'

export default {
  name: 'TaskDetail',
  components: { ProvenanceBadge, EditorRefBadge, VisibilityPicker, WorkHistory },
  props: {
    task: { type: Object, required: true },
    comments: { type: Array, default: () => [] },
    history: { type: Array, default: () => [] },
    onAddComment: { type: Function, default: undefined },
    onSetVisibility: { type: Function, default: undefined },
    onWatch: { type: Function, default: undefined },
    onUnwatch: { type: Function, default: undefined },
  },
  data() {
    return { draft: '' }
  },
  computed: {
    watching() {
      return (this.task.watchers || []).length > 0
    },
  },
  methods: {
    statusLabel,
    priorityLabel,
    toggleWatch() {
      if (this.watching) this.onUnwatch && this.onUnwatch()
      else this.onWatch && this.onWatch()
    },
    submitComment() {
      const body = this.draft.trim()
      if (!body || !this.onAddComment) return
      this.onAddComment(body)
      this.draft = ''
    },
  },
}
</script>
