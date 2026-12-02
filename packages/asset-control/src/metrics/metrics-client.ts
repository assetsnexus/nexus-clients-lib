import { createMetricsStore, type MetricsFrame, type MetricsStore, type SeriesPoint } from '@nexus/live-metrics'
import type { SocketFactory, SocketLike } from '../types.js'

export type AssetMetricsClient = {
  connect(): void
  disconnect(): void
  subscribe(cb: (keys: string[]) => void): () => void
  getStore(): MetricsStore
  /** Latest numeric value per metric key. */
  getLatest(): Record<string, number>
  /** Buffered points for one metric key (for sparklines). */
  getSeries(key: string): SeriesPoint[]
  /** All metric keys with buffered series. */
  getKeys(): string[]
}

function numeric(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (value && typeof value === 'object' && typeof (value as { value?: unknown }).value === 'number') {
    return (value as { value: number }).value
  }
  return null
}

export function createAssetMetricsClient(opts: {
  url: string | null
  openSocket: SocketFactory
  now?: () => number
}): AssetMetricsClient {
  const store = createMetricsStore({ now: opts.now })
  const latest: Record<string, number> = {}
  const listeners = new Set<(keys: string[]) => void>()
  let socket: SocketLike | null = null

  function ingest(frame: MetricsFrame): void {
    const changed: string[] = []
    if (frame.metrics && typeof frame.metrics === 'object') {
      for (const [key, raw] of Object.entries(frame.metrics)) {
        const value = numeric(raw)
        if (value == null) continue
        latest[key] = value
        changed.push(key)
      }
    }
    if (frame.samples && typeof frame.samples === 'object') {
      for (const [key, points] of Object.entries(frame.samples)) {
        if (!Array.isArray(points) || !points.length) continue
        const last = points[points.length - 1]
        if (Array.isArray(last) && typeof last[1] === 'number') {
          latest[key] = last[1]
          changed.push(key)
        }
      }
    }
    if (changed.length) {
      store.ingestFrame(frame)
      for (const fn of listeners) {
        try {
          fn(changed)
        } catch {
          /* listener */
        }
      }
    }
  }

  return {
    connect() {
      if (!opts.url || socket) return
      socket = opts.openSocket(opts.url)
      socket.onOpen(() => {
        try {
          socket?.send(JSON.stringify({ type: 'select', mode: 'all' }))
        } catch {
          /* ignore */
        }
      })
      socket.onMessage((data) => {
        try {
          const frame = JSON.parse(data) as MetricsFrame
          if (frame && typeof frame === 'object') ingest(frame)
        } catch {
          /* ignore malformed */
        }
      })
      store.start()
    },
    disconnect() {
      store.stop()
      try {
        socket?.close()
      } catch {
        /* ignore */
      }
      socket = null
    },
    subscribe(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    getStore: () => store,
    getLatest: () => ({ ...latest }),
    getSeries: (key) => store.getSeries(key),
    getKeys: () => store.getKeys(),
  }
}
