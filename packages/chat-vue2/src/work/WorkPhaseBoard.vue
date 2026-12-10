<template>
  <div class="nexus-work-phase-board">
    <div
      v-for="col in columns"
      :key="col.id"
      class="nexus-work-phase-board__column"
      @dragover.prevent
      @drop="drop(col.phaseId)"
    >
      <div class="nexus-work-phase-board__head">
        <span>{{ col.name }}</span>
        <span class="nexus-work-phase-board__count">{{ col.tasks.length }}</span>
      </div>
      <div class="nexus-work-phase-board__body">
        <div v-if="!col.tasks.length" class="nexus-work-phase-board__empty">{{ emptyLabel || 'No tasks' }}</div>
        <div
          v-for="(task, index) in col.tasks"
          :key="task.id"
          class="nexus-work-phase-board__card"
          draggable
          @dragstart="dragging = task"
          @dragover.prevent
          @drop.stop="drop(col.phaseId, index)"
          @click="onOpen && onOpen(task.id)"
        >
          <div class="nexus-work-phase-board__card-title">{{ task.title }}</div>
          <span v-if="task.status" class="nexus-work-phase-board__status">{{ task.status }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { dropRowToPhase, groupByPhase } from '@nexus/work-core'

export default {
  name: 'WorkPhaseBoard',
  props: {
    tasks: { type: Array, default: () => [] },
    phases: { type: Array, default: () => [] },
    onMove: { type: Function, default: undefined },
    onOpen: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
  data() {
    return { dragging: null }
  },
  computed: {
    grouped() {
      return groupByPhase(this.tasks, this.phases)
    },
    columns() {
      return [
        ...this.grouped.phases.map((p) => ({ id: p.id, name: p.name, tasks: p.tasks, phaseId: p.id })),
        { id: '__unassigned__', name: 'Unassigned', tasks: this.grouped.unassigned, phaseId: null },
      ]
    },
  },
  methods: {
    drop(phaseId, index) {
      const task = this.dragging
      this.dragging = null
      if (!task || !this.onMove) return
      const column =
        (phaseId ? this.grouped.phases.find((p) => p.id === phaseId)?.tasks : this.grouped.unassigned) || []
      const without = column.filter((t) => t.id !== task.id)
      const at = typeof index === 'number' ? index : without.length
      this.onMove(dropRowToPhase(task, phaseId, at, without))
    },
  },
}
</script>
