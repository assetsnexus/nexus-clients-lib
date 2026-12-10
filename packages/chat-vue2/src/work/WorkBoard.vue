<template>
  <div class="nexus-work-board">
    <div
      v-for="status in statuses"
      :key="status"
      class="nexus-work-board__column"
      @dragover.prevent
      @drop="drop(status)"
    >
      <div class="nexus-work-board__column-head">
        <span>{{ statusLabel(status) }}</span>
        <span class="nexus-work-board__count">{{ columns[status].length }}</span>
      </div>
      <div class="nexus-work-board__column-body">
        <div v-if="!columns[status].length" class="nexus-work-board__empty">{{ emptyLabel || 'No tasks' }}</div>
        <div
          v-for="(task, index) in columns[status]"
          :key="task.id"
          class="nexus-work-board__card"
          draggable
          @dragstart="dragging = task"
          @dragover.prevent
          @drop.stop="drop(status, index)"
          @click="onOpen && onOpen(task.id)"
        >
          <div class="nexus-work-board__card-title">{{ task.title }}</div>
          <div class="nexus-work-board__card-meta">
            <span
              v-if="task.priority"
              :class="['nexus-work-board__priority', `nexus-work-board__priority--${task.priority}`]"
            >{{ task.priority }}</span>
            <span v-if="task.dueDate" class="nexus-work-board__due">{{ task.dueDate }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { BOARD_STATUSES, dropRow, groupByStatus, statusLabel } from '@nexus/work-core'

export default {
  name: 'WorkBoard',
  props: {
    tasks: { type: Array, default: () => [] },
    statuses: { type: Array, default: () => [...BOARD_STATUSES] },
    onMove: { type: Function, default: undefined },
    onOpen: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
  data() {
    return { dragging: null }
  },
  computed: {
    columns() {
      return groupByStatus(this.tasks, this.statuses)
    },
  },
  methods: {
    statusLabel,
    drop(status, index) {
      const task = this.dragging
      this.dragging = null
      if (!task || !this.onMove) return
      const column = this.columns[status].filter((t) => t.id !== task.id)
      const at = typeof index === 'number' ? index : column.length
      this.onMove(dropRow(task, status, at, column))
    },
  },
}
</script>
