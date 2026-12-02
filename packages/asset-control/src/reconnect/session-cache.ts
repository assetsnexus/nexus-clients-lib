/** Per-asset session cache (localStorage when available, memory otherwise). */

export type SessionRecord = {
  assetId: string
  baseUrl: string
  sessionId: string
  mode: 'control' | 'view'
  savedAt: number
  routingMode?: 'auto' | 'p2p' | 'proxy'
  routeSettings?: Record<string, boolean>
}

export type SessionCache = {
  save(assetId: string, record: SessionRecord): void
  load(assetId: string): SessionRecord | null
  clear(assetId: string): void
}

const PREFIX = 'anx.asset-control.session.'

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function createSessionCache(): SessionCache {
  const memory = new Map<string, SessionRecord>()
  return {
    save(assetId, record) {
      memory.set(assetId, record)
      const store = storage()
      if (!store) return
      try {
        store.setItem(`${PREFIX}${assetId}`, JSON.stringify(record))
      } catch {
        /* quota */
      }
    },
    load(assetId) {
      const store = storage()
      if (store) {
        try {
          const raw = store.getItem(`${PREFIX}${assetId}`)
          if (raw) {
            const parsed = JSON.parse(raw) as SessionRecord
            if (parsed && parsed.assetId === assetId) return parsed
          }
        } catch {
          /* ignore */
        }
      }
      return memory.get(assetId) || null
    },
    clear(assetId) {
      memory.delete(assetId)
      const store = storage()
      if (!store) return
      try {
        store.removeItem(`${PREFIX}${assetId}`)
      } catch {
        /* ignore */
      }
    },
  }
}
