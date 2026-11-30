import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NexusChatApp, type NexusChatAppProps } from './NexusChatApp.js';
import { themeToCssVars, type NexusChatTheme } from '../theme.js';

/**
 * `split` is the legacy name for `docked`; it is accepted and normalised so an
 * older host keeps working.
 */
export type NexusChatWidgetMode = 'floating' | 'docked' | 'split';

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
  /** Docked pane width in px (resizable). */
  defaultDockWidth?: number;
  minDockWidth?: number;
  maxDockWidthRatio?: number;
  /**
   * Element to narrow while docked (a CSS selector). The shell sets its
   * `padding-right` to the dock width and restores it when the chat floats or
   * closes, so the page content is pushed aside instead of hidden underneath.
   * A host can also use the `--nexus-chat-dock-width` CSS variable instead.
   */
  dockTargetSelector?: string;
  /** Controlled open state. Omit to let the shell own it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Persist the open/closed state in `storageKey` (default true). Mode, floating
   * layout and dock width are always persisted; this adds the open flag so a
   * reload restores the window exactly as the user left it. Set false when the
   * host wants the window to always start closed.
   */
  persistOpen?: boolean;
  /** Hide the built-in floating action button (the host renders its own). */
  showFab?: boolean;
  fabPosition?: 'bottom-left' | 'bottom-right';
  onModeChange?: (mode: NexusChatWidgetMode) => void;
};

type Layout = { x: number; y: number; width: number; height: number };
type DragKind = 'move' | 'resize' | 'dock';

/** Persisted shell state, shared by the shell and `readChatShellState`. */
export type ChatShellPersistedState = {
  open?: boolean;
  mode?: NexusChatWidgetMode;
  layout?: Partial<Layout>;
  dockWidth?: number;
};

/**
 * Read the persisted shell state for a host's `storageKey`.
 *
 * A host that controls `open` itself (e.g. to open the chat from a button) can
 * seed its state from this so the window still restores across reloads. The
 * shell persists the same shape, so this is the single source of truth.
 */
export function readChatShellState(storageKey: string): ChatShellPersistedState {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    return JSON.parse(raw) as ChatShellPersistedState;
  } catch {
    return {};
  }
}

const DEFAULTS = {
  width: 760,
  height: 700,
  minWidth: 360,
  minHeight: 420,
  maxWidthRatio: 0.94,
  maxHeightRatio: 0.9,
  dockWidth: 420,
  minDockWidth: 320,
  maxDockWidthRatio: 0.7,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeMode(mode: NexusChatWidgetMode | undefined): 'floating' | 'docked' {
  return mode === 'docked' || mode === 'split' ? 'docked' : 'floating';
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
 * Floating / docked chat shell for hosts that do not have their own window
 * manager.
 *
 * - **floating** — a draggable window (header drag) that resizes from the
 *   bottom-right corner.
 * - **docked** — a full-height pane on the right edge. It narrows the page
 *   content (`dockTargetSelector` or `--nexus-chat-dock-width`) instead of
 *   covering it, and its width is resizable from the left edge.
 *
 * Mode, floating layout and dock width persist in localStorage. `open` can be
 * controlled by the host, and the built-in FAB can be hidden when the host
 * renders its own trigger.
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
  defaultDockWidth = DEFAULTS.dockWidth,
  minDockWidth = DEFAULTS.minDockWidth,
  maxDockWidthRatio = DEFAULTS.maxDockWidthRatio,
  dockTargetSelector,
  open: openProp,
  onOpenChange,
  persistOpen = true,
  showFab = true,
  fabPosition = 'bottom-right',
  onModeChange,
  theme,
  ...chatProps
}: NexusChatWidgetShellProps) {
  const [openState, setOpenState] = useState<boolean>(() => {
    if (!persistOpen || typeof window === 'undefined') return false;
    return Boolean(readChatShellState(storageKey).open);
  });
  const open = openProp ?? openState;
  const [mode, setMode] = useState<'floating' | 'docked'>(() => normalizeMode(defaultMode));
  const [layout, setLayout] = useState<Layout>(() =>
    defaultLayout(defaultWidth, defaultHeight, minWidth, minHeight, maxWidthRatio, maxHeightRatio),
  );
  const [dockWidth, setDockWidth] = useState(() =>
    clamp(defaultDockWidth, minDockWidth, typeof window === 'undefined' ? defaultDockWidth : window.innerWidth * maxDockWidthRatio),
  );
  const [dragging, setDragging] = useState<DragKind | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    startLayout: Layout;
    startDockWidth: number;
  } | null>(null);
  // The dock target's original padding, captured once so it can be restored.
  const dockTargetRef = useRef<HTMLElement | null>(null);
  const dockOriginalPaddingRef = useRef<string>('');

  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOpenState(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        mode?: NexusChatWidgetMode;
        layout?: Partial<Layout>;
        dockWidth?: number;
      };
      if (parsed.mode) setMode(normalizeMode(parsed.mode));
      if (parsed.layout) {
        setLayout(normalizeLayout(parsed.layout, minWidth, minHeight, maxWidthRatio, maxHeightRatio));
      }
      if (typeof parsed.dockWidth === 'number') {
        setDockWidth(clamp(parsed.dockWidth, minDockWidth, window.innerWidth * maxDockWidthRatio));
      }
    } catch {
      /* ignore corrupt storage */
    }
  }, [storageKey, minWidth, minHeight, maxWidthRatio, maxHeightRatio, minDockWidth, maxDockWidthRatio]);

  useEffect(() => {
    try {
      const next: ChatShellPersistedState = { mode, layout, dockWidth };
      if (persistOpen) next.open = open;
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* ignore quota/privacy-mode errors */
    }
  }, [storageKey, persistOpen, open, mode, layout, dockWidth]);

  // Narrow the page content while docked, and restore it when floating/closed.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const active = open && mode === 'docked';
    if (!active) return;
    root.style.setProperty('--nexus-chat-dock-width', `${dockWidth}px`);
    let target: HTMLElement | null = null;
    if (dockTargetSelector) {
      target = document.querySelector<HTMLElement>(dockTargetSelector);
      if (target) {
        if (!dockTargetRef.current) {
          dockOriginalPaddingRef.current = target.style.paddingRight;
          dockTargetRef.current = target;
        }
        target.style.paddingRight = `${dockWidth}px`;
      }
    }
    return () => {
      root.style.removeProperty('--nexus-chat-dock-width');
      if (target && dockTargetRef.current === target) {
        target.style.paddingRight = dockOriginalPaddingRef.current;
        dockTargetRef.current = null;
      }
    };
  }, [open, mode, dockWidth, dockTargetSelector]);

  const changeMode = useCallback(
    (next: 'floating' | 'docked') => {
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
        startDockWidth: dockWidth,
      };
      setDragging(kind);
    },
    [layout, dockWidth],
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
      } else if (dragging === 'dock') {
        // Dragging the left edge left widens the dock.
        setDockWidth(clamp(start.startDockWidth - dx, minDockWidth, window.innerWidth * maxDockWidthRatio));
      }
    };
    const up = () => setDragging(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [dragging, minWidth, minHeight, maxWidthRatio, maxHeightRatio, minDockWidth, maxDockWidthRatio]);

  const panelStyle = useMemo<React.CSSProperties>(
    () => (mode === 'docked' ? { width: dockWidth } : { left: layout.x, top: layout.y, width: layout.width, height: layout.height }),
    [mode, dockWidth, layout],
  );

  // The shell chrome (bar, panel, FAB) sits outside `.nexus-chat`, where the
  // chat applies the theme. Apply the same theme variables on the shell root so
  // the header bar and panel match the active theme instead of the dark `:root`
  // defaults.
  const themeVars = useMemo<React.CSSProperties>(
    () => themeToCssVars(theme as NexusChatTheme) as React.CSSProperties,
    [theme],
  );

  return (
    <div
      className="nexus-chat-widget-shell"
      data-mode={mode}
      data-open={open ? 'true' : 'false'}
      style={themeVars}
    >
      {showFab ? (
        <button
          className={`nexus-chat-widget-shell__fab nexus-chat-widget-shell__fab--${fabPosition}`}
          type="button"
          title={open ? 'Close Nexus chat' : 'Nexus chat'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? '×' : '💬'}
        </button>
      ) : null}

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
              title={mode === 'docked' ? 'Float the chat' : 'Pin the chat to the side'}
              aria-label={mode === 'docked' ? 'Float the chat' : 'Pin the chat to the side'}
              onClick={() => changeMode(mode === 'docked' ? 'floating' : 'docked')}
            >
              {mode === 'docked' ? 'Float' : 'Pin'}
            </button>
            <button type="button" title="Close" aria-label="Close chat" onClick={() => setOpen(false)}>
              ×
            </button>
          </div>

          <div className="nexus-chat-widget-shell__body">
            <NexusChatApp {...chatProps} theme={theme} />
          </div>

          {mode === 'floating' ? (
            <div
              className="nexus-chat-widget-shell__resize"
              title="Resize"
              onPointerDown={(event) => startDrag('resize', event)}
            />
          ) : (
            <div
              className="nexus-chat-widget-shell__dock-handle"
              title="Resize the dock"
              onPointerDown={(event) => startDrag('dock', event)}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
