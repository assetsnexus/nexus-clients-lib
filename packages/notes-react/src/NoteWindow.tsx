import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  clampNoteWindowPosition,
  clampNoteWindowSize,
  loadNoteWindowLayout,
  normalizeNoteWindowLayout,
  persistNoteWindowLayout,
  type NoteWindowLayout,
} from './noteWindowLayout'

export interface NoteWindowProps {
  windowId: string
  pinSide?: 'none' | 'left' | 'right'
  collapsed?: boolean
  headerDraggable?: boolean
  storageKey?: string
  header?: React.ReactNode
  children?: React.ReactNode
  onFocusWindow?: () => void
}

export function NoteWindow({
  windowId,
  pinSide = 'none',
  collapsed = false,
  headerDraggable = true,
  storageKey = 'anx-note-window-layouts',
  header,
  children,
  onFocusWindow,
}: NoteWindowProps) {
  const [layout, setLayout] = useState<NoteWindowLayout>(() =>
    loadNoteWindowLayout(storageKey, windowId),
  )
  const dragState = useRef<{
    startX: number
    startY: number
    origX: number
    origY: number
    width: number
    height: number
  } | null>(null)
  const resizeState = useRef<{
    startX: number
    startY: number
    origW: number
    origH: number
    x: number
    y: number
  } | null>(null)

  const isPinned = pinSide === 'left' || pinSide === 'right'

  useEffect(() => {
    setLayout(loadNoteWindowLayout(storageKey, windowId))
  }, [storageKey, windowId])

  const teardown = useCallback(() => {
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
    dragState.current = null
    resizeState.current = null
  }, [])

  const onPointerMove = useCallback((ev: PointerEvent) => {
    if (dragState.current) {
      const dx = ev.clientX - dragState.current.startX
      const dy = ev.clientY - dragState.current.startY
      const pos = clampNoteWindowPosition(
        dragState.current.origX + dx,
        dragState.current.origY + dy,
        dragState.current.width,
        dragState.current.height,
      )
      setLayout({ ...pos, width: dragState.current.width, height: dragState.current.height })
      return
    }
    if (resizeState.current) {
      const dx = ev.clientX - resizeState.current.startX
      const dy = ev.clientY - resizeState.current.startY
      const size = clampNoteWindowSize(
        resizeState.current.origW + dx,
        resizeState.current.origH + dy,
      )
      const pos = clampNoteWindowPosition(
        resizeState.current.x,
        resizeState.current.y,
        size.width,
        size.height,
      )
      setLayout({ ...pos, ...size })
    }
  }, [])

  const onPointerUp = useCallback(() => {
    if (dragState.current || resizeState.current) {
      setLayout((prev) => {
        const next = normalizeNoteWindowLayout(prev)
        persistNoteWindowLayout(storageKey, windowId, next)
        return next
      })
    }
    teardown()
  }, [storageKey, teardown, windowId])

  const bind = useCallback(() => {
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }, [onPointerMove, onPointerUp])

  useEffect(() => {
    const onResize = () => {
      if (isPinned) return
      setLayout((prev) => {
        const next = normalizeNoteWindowLayout(prev)
        persistNoteWindowLayout(storageKey, windowId, next)
        return next
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [isPinned, storageKey, windowId])

  const onHeaderPointerDown = useCallback(
    (ev: React.PointerEvent) => {
      if (!headerDraggable || isPinned) return
      if (ev.button != null && ev.button !== 0) return
      const target = ev.target as HTMLElement | null
      if (
        target &&
        target.closest &&
        target.closest('button, select, input, textarea, a, label, [role="button"], .dropdown-menu')
      ) {
        return
      }
      dragState.current = {
        startX: ev.clientX,
        startY: ev.clientY,
        origX: layout.x,
        origY: layout.y,
        width: layout.width,
        height: layout.height,
      }
      bind()
      if (ev.pointerId != null && (ev.currentTarget as HTMLElement).setPointerCapture) {
        try {
          ;(ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId)
        } catch (_) {
          /* ignore */
        }
      }
    },
    [bind, headerDraggable, isPinned, layout],
  )

  const onResizePointerDown = useCallback(
    (ev: React.PointerEvent) => {
      resizeState.current = {
        startX: ev.clientX,
        startY: ev.clientY,
        origW: layout.width,
        origH: layout.height,
        x: layout.x,
        y: layout.y,
      }
      bind()
      if (ev.pointerId != null && (ev.currentTarget as HTMLElement).setPointerCapture) {
        try {
          ;(ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId)
        } catch (_) {
          /* ignore */
        }
      }
    },
    [bind, layout],
  )

  const rootStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (isPinned) return undefined
    if (collapsed) {
      return { width: '280px', height: 'auto', left: `${layout.x}px`, top: `${layout.y}px` }
    }
    return {
      left: `${layout.x}px`,
      top: `${layout.y}px`,
      width: `${layout.width}px`,
      height: `${layout.height}px`,
    }
  }, [collapsed, isPinned, layout])

  const className = [
    'note-window',
    collapsed ? 'is-collapsed' : '',
    pinSide === 'left' ? 'is-pinned-left' : '',
    pinSide === 'right' ? 'is-pinned-right' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={className} style={rootStyle} onPointerDown={onFocusWindow}>
      <div className="note-window__shell card shadow">
        {header ? (
          <div className="note-window__header-drag" onPointerDown={onHeaderPointerDown}>
            {header}
          </div>
        ) : null}
        {children}
        {!collapsed && !isPinned ? (
          <div
            className="note-window__resize"
            aria-hidden="true"
            onPointerDown={(ev) => {
              ev.stopPropagation()
              ev.preventDefault()
              onResizePointerDown(ev)
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
