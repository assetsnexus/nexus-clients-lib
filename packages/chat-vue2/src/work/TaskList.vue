<template>
  <div class="nexus-work-task-list">
    <div v-if="!tasks.length" class="nexus-work-task-list--empty">{{ emptyLabel || 'No tasks' }}</div>
    <ul v-else>
      <li
        v-for="t in tasks"
        :key="t.id"
        class="nexus-work-task-list__row"
        :style="{ cursor: onOpen ? 'pointer' : undefined }"
        @click="onOpen && onOpen(t.id)"
      >
        <span class="nexus-work-task-list__title">{{ t.title }}</span>
        <span :class="['nexus-work-task-list__status', `nexus-work-task-list__status--${t.status || 'open'}`]">{{ statusLabel(t.status) }}</span>
        <span class="nexus-work-task-list__priority">{{ priorityLabel(t.priority) }}</span>
        <span v-if="t.identityLabel" class="nexus-work-task-list__identity">{{ t.identityLabel }}</span>
        <span v-if="t.dueDate" class="nexus-work-task-list__due">{{ t.dueDate }}</span>
      </li>
    </ul>
  </div>
</template>

<script>
import { priorityLabel, statusLabel } from '@nexus/work-core'

export default {
  name: 'TaskList',
  props: {
    tasks: { type: Array, default: () => [] },
    onOpen: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
  methods: { statusLabel, priorityLabel },
}
</script>
