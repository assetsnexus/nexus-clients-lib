export interface NoteWindowLayout {
  x: number
  y: number
  width: number
  height: number
}

const DEFAULT_WIDTH = 400
const DEFAULT_HEIGHT = 520
const MIN_WIDTH = 320
const MIN_HEIGHT = 240
const MARGIN = 12

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

export function defaultNoteWindowLayout(): NoteWindowLayout {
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
}

export function clampNoteWindowSize(width: number, height: number) {
  if (typeof window === 'undefined') return { width, height }
  return {
    width: clamp(width, MIN_WIDTH, Math.max(MIN_WIDTH, window.innerWidth - MARGIN * 2)),
    height: clamp(height, MIN_HEIGHT, Math.max(MIN_HEIGHT, window.innerHeight - MARGIN * 2)),
  }
}

export function clampNoteWindowPosition(x: number, y: number, width: number, height: number) {
  if (typeof window === 'undefined') return { x, y }
  return {
    x: clamp(x, MARGIN, Math.max(MARGIN, window.innerWidth - width - MARGIN)),
    y: clamp(y, MARGIN, Math.max(MARGIN, window.innerHeight - height - MARGIN)),
  }
}

export function normalizeNoteWindowLayout(layout: NoteWindowLayout): NoteWindowLayout {
  const size = clampNoteWindowSize(
    Number(layout.width) || DEFAULT_WIDTH,
    Number(layout.height) || DEFAULT_HEIGHT,
  )
  const pos = clampNoteWindowPosition(
    Number(layout.x) || 0,
    Number(layout.y) || 0,
    size.width,
    size.height,
  )
  return { ...pos, ...size }
}

export function loadNoteWindowLayout(storageKey: string, windowId: string): NoteWindowLayout {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return defaultNoteWindowLayout()
    const store = JSON.parse(raw)
    const saved = store && store[windowId]
    return saved ? normalizeNoteWindowLayout(saved) : defaultNoteWindowLayout()
  } catch (_) {
    return defaultNoteWindowLayout()
  }
}

export function persistNoteWindowLayout(
  storageKey: string,
  windowId: string,
  layout: NoteWindowLayout,
) {
  try {
    const raw = localStorage.getItem(storageKey)
    const store = raw ? JSON.parse(raw) : {}
    store[windowId] = layout
    localStorage.setItem(storageKey, JSON.stringify(store))
  } catch (_) {
    /* ignore */
  }
}
