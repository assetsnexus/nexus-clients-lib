<template>
  <div
    class="note-window"
    :class="{
      'is-collapsed': collapsed,
      'is-pinned-left': isPinnedLeft,
      'is-pinned-right': isPinnedRight,
    }"
    :style="rootStyle"
    @pointerdown="$emit('focus-window')"
  >
    <div class="note-window__shell card shadow">
      <slot />
      <div
        v-if="!collapsed && !isPinned"
        class="note-window__resize"
        aria-hidden="true"
        @pointerdown.stop.prevent="onResizePointerDown"
      />
    </div>
  </div>
</template>

<script>
const DEFAULT_WIDTH = 400
const DEFAULT_HEIGHT = 520
const MIN_WIDTH = 320
const MIN_HEIGHT = 240
const MARGIN = 12

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

export default {
  name: 'NoteWindow',
  props: {
    windowId: { type: String, required: true },
    pinSide: { type: String, default: 'none' },
    collapsed: { type: Boolean, default: false },
    headerDraggable: { type: Boolean, default: true },
    storageKey: { type: String, default: 'anx-note-window-layouts' },
  },
  data() {
    return {
      layout: this.defaultLayout(),
      dragState: null,
      resizeState: null,
    }
  },
  computed: {
    isPinned() {
      return this.pinSide === 'left' || this.pinSide === 'right'
    },
    isPinnedLeft() {
      return this.pinSide === 'left'
    },
    isPinnedRight() {
      return this.pinSide === 'right'
    },
    rootStyle() {
      if (this.isPinned) return null
      if (this.collapsed) {
        return {
          width: '280px',
          height: 'auto',
          left: `${this.layout.x}px`,
          top: `${this.layout.y}px`,
        }
      }
      const { x, y, width, height } = this.layout
      return {
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${height}px`,
      }
    },
  },
  mounted() {
    this.layout = this.loadLayout()
    window.addEventListener('resize', this.onWindowResize)
  },
  beforeDestroy() {
    window.removeEventListener('resize', this.onWindowResize)
    this.teardownPointerListeners()
  },
  methods: {
    defaultLayout() {
      if (typeof window === 'undefined') {
        return { x: 48, y: 48, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT }
      }
      const width = Math.min(DEFAULT_WIDTH, Math.max(MIN_WIDTH, window.innerWidth - MARGIN * 2))
      const height = Math.min(DEFAULT_HEIGHT, Math.max(MIN_HEIGHT, window.innerHeight - MARGIN * 2))
      return {
        x: Math.max(MARGIN, window.innerWidth - width - MARGIN),
        y: Math.max(MARGIN, window.innerHeight - height - 90),
        width,
        height,
      }
    },
    clampSize(width, height) {
      if (typeof window === 'undefined') return { width, height }
      return {
        width: clamp(width, MIN_WIDTH, Math.max(MIN_WIDTH, window.innerWidth - MARGIN * 2)),
        height: clamp(height, MIN_HEIGHT, Math.max(MIN_HEIGHT, window.innerHeight - MARGIN * 2)),
      }
    },
    clampPosition(x, y, width, height) {
      if (typeof window === 'undefined') return { x, y }
      return {
        x: clamp(x, MARGIN, Math.max(MARGIN, window.innerWidth - width - MARGIN)),
        y: clamp(y, MARGIN, Math.max(MARGIN, window.innerHeight - height - MARGIN)),
      }
    },
    normalizeLayout(layout) {
      const size = this.clampSize(Number(layout.width) || DEFAULT_WIDTH, Number(layout.height) || DEFAULT_HEIGHT)
      const pos = this.clampPosition(Number(layout.x) || 0, Number(layout.y) || 0, size.width, size.height)
      return { ...pos, ...size }
    },
    loadLayout() {
      try {
        const raw = localStorage.getItem(this.storageKey)
        if (!raw) return this.defaultLayout()
        const store = JSON.parse(raw)
        const saved = store && store[this.windowId]
        return saved ? this.normalizeLayout(saved) : this.defaultLayout()
      } catch (_) {
        return this.defaultLayout()
      }
    },
    persistLayout() {
      try {
        const raw = localStorage.getItem(this.storageKey)
        const store = raw ? JSON.parse(raw) : {}
        store[this.windowId] = this.layout
        localStorage.setItem(this.storageKey, JSON.stringify(store))
      } catch (_) { /* ignore */ }
    },
    onWindowResize() {
      if (this.isPinned) return
      this.layout = this.normalizeLayout(this.layout)
      this.persistLayout()
    },
    onHeaderDragStart(ev) {
      if (!this.headerDraggable || this.isPinned) return
      if (!ev || (ev.button != null && ev.button !== 0)) return
      const target = ev.target
      if (
        target &&
        target.closest &&
        target.closest('button, select, input, textarea, a, label, [role="button"], .dropdown-menu')
      ) {
        return
      }
      this.dragState = {
        startX: ev.clientX,
        startY: ev.clientY,
        origX: this.layout.x,
        origY: this.layout.y,
        width: this.layout.width,
        height: this.layout.height,
      }
      this.bindPointerListeners()
      if (ev.pointerId != null && ev.currentTarget && ev.currentTarget.setPointerCapture) {
        try {
          ev.currentTarget.setPointerCapture(ev.pointerId)
        } catch (_) { /* ignore */ }
      }
    },
    onResizePointerDown(ev) {
      this.resizeState = {
        startX: ev.clientX,
        startY: ev.clientY,
        origW: this.layout.width,
        origH: this.layout.height,
        x: this.layout.x,
        y: this.layout.y,
      }
      this.bindPointerListeners()
      if (ev.pointerId != null && ev.currentTarget && ev.currentTarget.setPointerCapture) {
        try {
          ev.currentTarget.setPointerCapture(ev.pointerId)
        } catch (_) { /* ignore */ }
      }
    },
    bindPointerListeners() {
      window.addEventListener('pointermove', this.onWindowPointerMove)
      window.addEventListener('pointerup', this.onWindowPointerUp)
      window.addEventListener('pointercancel', this.onWindowPointerUp)
    },
    teardownPointerListeners() {
      window.removeEventListener('pointermove', this.onWindowPointerMove)
      window.removeEventListener('pointerup', this.onWindowPointerUp)
      window.removeEventListener('pointercancel', this.onWindowPointerUp)
      this.dragState = null
      this.resizeState = null
    },
    onWindowPointerMove(ev) {
      if (this.dragState) {
        const dx = ev.clientX - this.dragState.startX
        const dy = ev.clientY - this.dragState.startY
        const pos = this.clampPosition(
          this.dragState.origX + dx,
          this.dragState.origY + dy,
          this.dragState.width,
          this.dragState.height,
        )
        this.layout = { ...pos, width: this.dragState.width, height: this.dragState.height }
        return
      }
      if (this.resizeState) {
        const dx = ev.clientX - this.resizeState.startX
        const dy = ev.clientY - this.resizeState.startY
        const size = this.clampSize(this.resizeState.origW + dx, this.resizeState.origH + dy)
        const pos = this.clampPosition(this.resizeState.x, this.resizeState.y, size.width, size.height)
        this.layout = { ...pos, ...size }
      }
    },
    onWindowPointerUp() {
      if (this.dragState || this.resizeState) {
        this.layout = this.normalizeLayout(this.layout)
        this.persistLayout()
      }
      this.teardownPointerListeners()
    },
    resetLayout() {
      this.layout = this.defaultLayout()
      this.persistLayout()
      return this.layout
    },
  },
}
</script>

<style scoped>
.note-window {
  position: fixed;
  z-index: 2002;
  pointer-events: auto;
}
.note-window.is-pinned-right {
  right: 0;
  top: 60px;
  bottom: 0;
  width: 400px;
}
.note-window.is-pinned-left {
  left: 260px;
  top: 60px;
  bottom: 0;
  width: 400px;
}
.note-window__shell {
  height: 100%;
  width: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  margin: 0;
  position: relative;
}
.note-window.is-collapsed .note-window__shell {
  height: auto;
}
.note-window__resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: se-resize;
  z-index: 5;
  touch-action: none;
}
.note-window__resize::after {
  content: '';
  position: absolute;
  right: 4px;
  bottom: 4px;
  width: 8px;
  height: 8px;
  border-right: 2px solid rgba(102, 97, 91, 0.55);
  border-bottom: 2px solid rgba(102, 97, 91, 0.55);
}
</style>
