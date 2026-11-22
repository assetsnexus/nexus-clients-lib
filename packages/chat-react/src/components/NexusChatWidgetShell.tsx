import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NexusChatApp, type NexusChatAppProps } from './NexusChatApp.js';

export type NexusChatWidgetMode = 'floating' | 'split';

export type NexusChatWidgetShellProps = Omit<NexusChatAppProps, 'collapsed' | 'className'> & {
  /** Header label. */
  title?: string;
  /** localStorage key for mode/layout. */
  storageKey?: string;
  defaultMode?: NexusChatWidgetMode;
  defaultWidth?: number;
  defaultHeight?: number;
  minWidth?: number;
  minHeight?: number;
  maxWidthRatio?: number;
  maxHeightRatio?: number;
  /** Split pane width as a fraction of the viewport (0.22–0.7). */
  splitRatio?: number;
  onModeChange?: (mode: NexusChatWidgetMode) => void;
};

type Layout = { x: number; y: number; width: number; height: number };
type DragKind = 'move' | 'resize' | 'split';

const DEFAULTS = {
  width: 760,
  height: 700,
  minWidth: 360,
  minHeight: 420,
  maxWidthRatio: 0.94,
  maxHeightRatio: 0.9,
  splitRatio: 0.5,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function defaultLayout(width: number, height: number, minWidth: number, minHeight: number, maxWidthRatio: number, maxHeightRatio: number): Layout {
  if (typeof window === 'undefined') return { x: 48, y: 48, width, height };
  const w = clamp(width, minWidth, window.innerWidth * maxWidthRatio);
  const h = clamp(height, minHeight, window.innerHeight * maxHeightRatio);
  return {
    x: Math.max(8, window.innerWidth - w - 20),
    y: Math.max(8, window.innerHeight - h - 84),
    width: w,
    height: h,
  };
}

function normalizeLayout(
  layout: Partial<Layout> | null | undefined,
  minWidth: number,
  minHeight: number,
  maxWidthRatio: number,
  maxHeightRatio: number,
): Layout {
  const base = defaultLayout(DEFAULTS.width, DEFAULTS.height, minWidth, minHeight, maxWidthRatio, maxHeightRatio);
  if (!layout) return base;
  const width = clamp(Number(layout.width) || base.width, minWidth, typeof window === 'undefined' ? base.width : window.innerWidth * maxWidthRatio);
  const height = clamp(Number(layout.height) || base.height, minHeight, typeof window === 'undefined' ? base.height : window.innerHeight * maxHeightRatio);
  const x = clamp(Number(layout.x) || base.x, 8, typeof window === 'undefined' ? base.x : Math.max(8, window.innerWidth - width - 8));
  const y = clamp(Number(layout.y) || base.y, 8, typeof window === 'undefined' ? base.y : Math.max(8, window.innerHeight - height - 8));
  return { x, y, width, height };
}

/**
 * Floating/split chat shell for hosts that do not have their own window
 * manager. Resizable in floating mode, draggable by the header, and a
 * split-screen pane that fills the right edge. Layout and mode persist in
 * localStorage.
 */
export function NexusChatWidgetShell({
  title = 'Nexus chat',
  storageKey = 'nexus-chat-widget-shell-v1',
  defaultMode = 'floating',
  defaultWidth = DEFAULTS.width,
  defaultHeight = DEFAULTS.height,
  minWidth = DEFAULTS.minWidth,
  minHeight = DEFAULTS.minHeight,
  maxWidthRatio = DEFAULTS.maxWidthRatio,
  maxHeightRatio = DEFAULTS.maxHeightRatio,
  splitRatio: splitRatioProp = DEFAULTS.splitRatio,
  onModeChange,
  ...chatProps
}: NexusChatWidgetShellProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<NexusChatWidgetMode>(defaultMode);
  const [layout, setLayout] = useState<Layout>(() =>
    defaultLayout(defaultWidth, defaultHeight, minWidth, minHeight, maxWidthRatio, maxHeightRatio),
  );
  const [splitRatio, setSplitRatio] = useState(() => clamp(splitRatioProp, 0.22, 0.7));
  const [dragging, setDragging] = useState<DragKind | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    startLayout: Layout;
    startRatio: number;
  } | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        mode?: NexusChatWidgetMode;
        layout?: Partial<Layout>;
        splitRatio?: number;
      };
      if (parsed.mode === 'floating' || parsed.mode === 'split') setMode(parsed.mode);
      if (parsed.layout) {
        setLayout(normalizeLayout(parsed.layout, minWidth, minHeight, maxWidthRatio, maxHeightRatio));
      }
      if (typeof parsed.splitRatio === 'number') {
        setSplitRatio(clamp(parsed.splitRatio, 0.22, 0.7));
      }
    } catch {
      /* ignore corrupt storage */
    }
  }, [storageKey, minWidth, minHeight, maxWidthRatio, maxHeightRatio]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ mode, layout, splitRatio }));
    } catch {
      /* ignore quota/privacy-mode errors */
    }
  }, [storageKey, mode, layout, splitRatio]);

  const changeMode = useCallback(
    (next: NexusChatWidgetMode) => {
      setMode(next);
      onModeChange?.(next);
    },
    [onModeChange],
  );

  const startDrag = useCallback(
    (kind: DragKind, event: React.PointerEvent) => {
      event.preventDefault();
      dragRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        startLayout: layout,
        startRatio: splitRatio,
      };
      setDragging(kind);
    },
    [layout, splitRatio],
  );

  useEffect(() => {
    if (!dragging) return;
    const move = (event: PointerEvent) => {
      const start = dragRef.current;
      if (!start || typeof window === 'undefined') return;
      const dx = event.clientX - start.startX;
      const dy = event.clientY - start.startY;
      if (dragging === 'move') {
        setLayout((prev) => ({
          ...prev,
          x: clamp(start.startLayout.x + dx, 8, Math.max(8, window.innerWidth - prev.width - 8)),
          y: clamp(start.startLayout.y + dy, 8, Math.max(8, window.innerHeight - prev.height - 8)),
        }));
      } else if (dragging === 'resize') {
        setLayout((prev) => ({
          ...prev,
          width: clamp(start.startLayout.width + dx, minWidth, window.innerWidth * maxWidthRatio),
          height: clamp(start.startLayout.height + dy, minHeight, window.innerHeight * maxHeightRatio),
        }));
      } else if (dragging === 'split') {
        setSplitRatio(clamp(start.startRatio - dx / window.innerWidth, 0.22, 0.7));
      }
    };
    const up = () => setDragging(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [dragging, minWidth, minHeight, maxWidthRatio, maxHeightRatio]);

  const panelStyle = useMemo<React.CSSProperties>(
    () =>
      mode === 'split'
        ? { width: `${splitRatio * 100}%` }
        : { left: layout.x, top: layout.y, width: layout.width, height: layout.height },
    [mode, splitRatio, layout],
  );

  return (
    <div className="nexus-chat-widget-shell" data-mode={mode}>
      <button
        className="nexus-chat-widget-shell__fab"
        type="button"
        title={open ? 'Close Nexus chat' : 'Nexus chat'}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? '×' : '💬'}
      </button>

      {open ? (
        <div
          className={`nexus-chat-widget-shell__panel nexus-chat-widget-shell__panel--${mode}`}
          style={panelStyle}
        >
          <div
            className="nexus-chat-widget-shell__bar"
            onPointerDown={(event) => {
              if (mode === 'floating') startDrag('move', event);
            }}
          >
            <strong>{title}</strong>
            <button
              type="button"
              title={mode === 'split' ? 'Float the chat' : 'Split screen'}
              onClick={() => changeMode(mode === 'split' ? 'floating' : 'split')}
            >
              {mode === 'split' ? 'Float' : 'Split'}
            </button>
            <button type="button" title="Close" onClick={() => setOpen(false)}>
              ×
            </button>
          </div>

          <div className="nexus-chat-widget-shell__body">
            <NexusChatApp {...chatProps} />
          </div>

          {mode === 'floating' ? (
            <div
              className="nexus-chat-widget-shell__resize"
              title="Resize"
              onPointerDown={(event) => startDrag('resize', event)}
            />
          ) : (
            <div
              className="nexus-chat-widget-shell__split-handle"
              title="Resize split"
              onPointerDown={(event) => startDrag('split', event)}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
