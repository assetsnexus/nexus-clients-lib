/**
 * Generic live-refresh poller for asset webviews.
 *
 * The edge / registry snapshot is polled on an interval so the view stays live
 * without a manual reload. The poller never overlaps refreshes and pauses while
 * the page is hidden. It is injectable (timers + visibility) so it can be
 * unit-tested without a DOM.
 */

export type LivePollerOptions = {
  /** Poll interval in milliseconds (default 3000). */
  intervalMs?: number
  /** The refresh callback; may be async. */
  refresh: () => Promise<void> | void
  /** Returns true when the page is hidden (default: `document.hidden`). */
  isHidden?: () => boolean
  setIntervalFn?: (handler: () => void, ms: number) => unknown
  clearIntervalFn?: (handle: unknown) => void
  /** Subscribe to visibility changes; returns an unsubscribe function. */
  onVisibilityChange?: (handler: () => void) => (() => void) | void
}

export type LivePoller = {
  start(): void
  stop(): void
  /** Run one refresh now (respecting the in-flight guard). */
  tick(): Promise<void>
}

export function createLivePoller(options: LivePollerOptions): LivePoller {
  const intervalMs = options.intervalMs ?? 3000
  const isHidden =
    options.isHidden ||
    (() => typeof document !== 'undefined' && !!document.hidden)
  const setIntervalFn =
    options.setIntervalFn ||
    ((handler: () => void, ms: number) => setInterval(handler, ms))
  const clearIntervalFn =
    options.clearIntervalFn || ((handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>))

  let timer: unknown = null
  let inFlight = false
  let unsubscribe: (() => void) | null = null

  async function tick(): Promise<void> {
    if (inFlight) return
    inFlight = true
    try {
      await options.refresh()
    } finally {
      inFlight = false
    }
  }

  function start(): void {
    if (timer != null) return
    timer = setIntervalFn(() => {
      if (isHidden()) return
      void tick()
    }, intervalMs)
    if (options.onVisibilityChange) {
      const off = options.onVisibilityChange(() => {
        if (!isHidden()) void tick()
      })
      if (typeof off === 'function') unsubscribe = off
    }
  }

  function stop(): void {
    if (timer != null) {
      clearIntervalFn(timer)
      timer = null
    }
    if (unsubscribe) {
      unsubscribe()
      unsubscribe = null
    }
  }

  return { start, stop, tick }
}
