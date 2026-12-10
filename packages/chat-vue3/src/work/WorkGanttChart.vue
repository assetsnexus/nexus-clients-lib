<template>
  <div class="nexus-work-gantt">
    <div v-if="!model.rows.length" class="nexus-work-gantt--empty">{{ emptyLabel || 'No tasks' }}</div>
    <svg v-else :width="width" :height="height" role="img" aria-label="Gantt chart">
      <text class="nexus-work-gantt__axis" :x="labelW + pad" y="14">{{ axisLabel }}</text>
      <g v-for="(row, i) in model.rows" :key="row.id" :style="{ cursor: onOpen ? 'pointer' : undefined }" @click="onOpen && onOpen(row.id)">
        <text class="nexus-work-gantt__label" x="0" :y="rowY(i) + 20">
          {{ row.phaseName ? row.phaseName + ' · ' : '' }}{{ row.title }}
        </text>
        <rect v-if="row.baseline" class="nexus-work-gantt__baseline" :x="x(row.baseline.start)" :y="rowY(i) + 4" :width="barW(row.baseline)" height="6" rx="2" />
        <rect v-if="row.planned" class="nexus-work-gantt__planned" :x="x(row.planned.start)" :y="rowY(i) + 12" :width="barW(row.planned)" height="8" rx="2" />
        <rect v-if="row.actual" class="nexus-work-gantt__actual" :x="x(row.actual.start)" :y="rowY(i) + 22" :width="barW(row.actual)" height="5" rx="2" />
        <polygon
          v-for="m in row.milestones"
          :key="m.id"
          class="nexus-work-gantt__milestone"
          :points="`${x(m.date)},${rowY(i) + 10} ${x(m.date) + 5},${rowY(i) + 16} ${x(m.date)},${rowY(i) + 22} ${x(m.date) - 5},${rowY(i) + 16}`"
        />
      </g>
      <line
        v-for="dep in depLines"
        :key="dep.key"
        class="nexus-work-gantt__dep"
        :x1="dep.x1"
        :y1="dep.y1"
        :x2="dep.x2"
        :y2="dep.y2"
      />
    </svg>
  </div>
</template>

<script>
import { buildGanttRows } from '@nexus/work-core'

const ROW_H = 34
const LABEL_W = 200
const TIMELINE_W = 760
const PAD = 10
const HEADER_H = 22

export default {
  name: 'WorkGanttChart',
  props: {
    tasks: { type: Array, default: () => [] },
    baseline: { type: Object, default: null },
    milestones: { type: Array, default: () => [] },
    phases: { type: Array, default: () => [] },
    dependencies: { type: Array, default: () => [] },
    onOpen: { type: Function, default: undefined },
    emptyLabel: { type: String, default: undefined },
  },
  data() {
    return { labelW: LABEL_W, pad: PAD }
  },
  computed: {
    model() {
      return buildGanttRows(this.tasks, {
        baseline: this.baseline,
        milestones: this.milestones,
        phases: this.phases,
        dependencies: this.dependencies,
      })
    },
    startMs() {
      return this.model.range ? this.model.range.start.getTime() : Date.now()
    },
    endMs() {
      return this.model.range ? this.model.range.end.getTime() : this.startMs + 86400000
    },
    spanMs() {
      return Math.max(1, this.endMs - this.startMs)
    },
    width() {
      return LABEL_W + TIMELINE_W
    },
    height() {
      return HEADER_H + this.model.rows.length * ROW_H + 8
    },
    axisLabel() {
      if (!this.model.range) return ''
      return `${this.model.range.start.toISOString().slice(0, 10)} → ${this.model.range.end.toISOString().slice(0, 10)}`
    },
    depLines() {
      const out = []
      this.model.rows.forEach((row, i) => {
        for (const dep of row.dependencies) {
          const toIndex = this.model.rows.findIndex((r) => r.id === dep.to)
          const from = row.planned
          const to = toIndex >= 0 ? this.model.rows[toIndex].planned : null
          if (!from || !to) continue
          out.push({
            key: `${dep.from}-${dep.to}`,
            x1: this.x(from.end),
            y1: this.rowY(i) + 16,
            x2: this.x(to.start),
            y2: this.rowY(toIndex) + 16,
          })
        }
      })
      return out
    },
  },
  methods: {
    x(d) {
      return LABEL_W + PAD + ((d.getTime() - this.startMs) / this.spanMs) * (TIMELINE_W - PAD * 2)
    },
    rowY(i) {
      return HEADER_H + i * ROW_H
    },
    barW(s) {
      return Math.max(2, this.x(s.end) - this.x(s.start))
    },
  },
}
</script>
