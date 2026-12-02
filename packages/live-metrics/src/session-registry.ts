/**
 * Cross-tab registry of active asset live/control sessions.
 *
 * One tab owns a session (it holds the metrics/camera sockets). Every other
 * tab reads the registry so it can preload the discovered route, cameras,
 * metric list, controller mapping and 3D/VR model cache instead of starting a
 * redundant session.
 *
 * Persistence: localStorage (survives a refresh). Cross-tab: BroadcastChannel
 * (instant). Expiry: a session that stops heartbeating is dropped after
 * `ttlMs`, so a crashed/closed owner tab cannot leave a phantom session.
 *
 * Framework-free and fully injectable (`now`, `storage`, `channel`, `tabId`)
 * so it is unit-testable without a browser.
 */

export type SessionStatus = 'connecting' | 'live' | 'placeholder' | 'ended'

export type SessionRoute = {
  id: string
  url?: string
  routeType?: string
  latency?: number
  reachable?: boolean
  isCurrent?: boolean
  certError?: boolean
}

export type SessionCamera = {
  cameraId: string
  label?: string
  streamActive?: boolean
}

export type LiveSessionRecord = {
  assetId: string
  assetName?: string
  blueprintId?: string
  clusterId?: string
  placementId?: string
  sessionId?: string
  baseUrl?: string
  /** Best/current route discovered by the owning tab. */
  routeId?: string
  routeUrl?: string
  routes?: SessionRoute[]
  cameras?: SessionCamera[]
  /** Metric ids the session is streaming (for time-series repopulation). */
  metricIds?: string[]
  /** Client-side controller mapping/profile id. */
  controllerProfileId?: string
  controllerModeId?: string
  /** Cache key for the 3D/VR blueprint model. */
  modelCacheKey?: string
  /** Which client surface owns the session (`portal` chip vs the control page). */
  owner?: 'portal' | 'page'
  status: SessionStatus
  ownerTabId: string
  startedAt: number
  updatedAt: number
  expiresAt: number
}

export type StorageLike = {
  getItem: (k: string) => string | null
  setItem: (k: string, v: string) => void
  removeItem: (k: string) => void
}

export type BroadcastChannelLike = {
  postMessage: (msg: unknown) => void
  addEventListener: (type: 'message', cb: (ev: { data: unknown }) => void) => void
  removeEventListener: (type: 'message', cb: (ev: { data: unknown }) => void) => void
  close?: () => void
}

export type SessionRegistryOptions = {
  storage?: StorageLike | null
  channel?: BroadcastChannelLike | null
  now?: () => number
  tabId?: string
  /** A session with no heartbeat for this long is dropped. */
  ttlMs?: number
  storageKey?: string
  channelName?: string
}

export type SessionRegistry = {
  readonly tabId: string
  /** Create or update a session owned by this tab. */
  register: (input: Partial<LiveSessionRecord> & { assetId: string }) => LiveSessionRecord
  /** Patch fields on an existing session (owner tab). */
  update: (assetId: string, patch: Partial<LiveSessionRecord>) => LiveSessionRecord | null
  /** Refresh `updatedAt`/`expiresAt` so the session is not expired. */
  heartbeat: (assetId: string) => void
  get: (assetId: string) => LiveSessionRecord | null
  /** Active (connecting/live) session for an asset, if any. */
  activeForAsset: (assetId: string) => LiveSessionRecord | null
  list: () => LiveSessionRecord[]
  /** Mark a session ended and remove it (owner tab). */
  release: (assetId: string) => void
  /** Drop sessions past their expiry. Returns the removed asset ids. */
  cleanupExpired: () => string[]
  subscribe: (fn: (list: LiveSessionRecord[]) => void) => () => void
  /** Detach the channel listener (tests / teardown). */
  close: () => void
}

const DEFAULT_TTL_MS = 90_000
const DEFAULT_STORAGE_KEY = 'anx-live-session-registry'
const DEFAULT_CHANNEL = 'anx-live-session-registry'

function randomTabId(): string {
  return `tab-${Math.random().toString(36).slice(2, 10)}`
}

function isActive(status: SessionStatus): boolean {
  return status === 'connecting' || status === 'live'
}

export function createSessionRegistry(options: SessionRegistryOptions = {}): SessionRegistry {
  const now = options.now || (() => Date.now())
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
  const storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY
  const channelName = options.channelName ?? DEFAULT_CHANNEL
  const tabId = options.tabId || randomTabId()
  const storage =
    options.storage !== undefined
      ? options.storage
      : typeof localStorage !== 'undefined'
        ? localStorage
        : null
  const channel =
    options.channel !== undefined
      ? options.channel
      : typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(channelName)
        : null

  const sessions = new Map<string, LiveSessionRecord>()
  const listeners = new Set<(list: LiveSessionRecord[]) => void>()

  function snapshot(): LiveSessionRecord[] {
    return [...sessions.values()]
      .map((row) => ({ ...row }))
      .sort((a, b) => a.startedAt - b.startedAt)
  }

  function emit(): void {
    const list = snapshot()
    for (const fn of listeners) {
      try {
        fn(list)
      } catch {
        /* listener */
      }
    }
  }

  function persist(): void {
    if (!storage) return
    try {
      storage.setItem(storageKey, JSON.stringify(snapshot()))
    } catch {
      /* quota */
    }
  }

  function broadcast(): void {
    if (!channel) return
    try {
      channel.postMessage({ kind: 'sessions', from: tabId, rows: snapshot() })
    } catch {
      /* channel closed */
    }
  }

  function commit(): void {
    persist()
    broadcast()
    emit()
  }

  function hydrate(): void {
    if (!storage) return
    let rows: unknown = null
    try {
      rows = JSON.parse(storage.getItem(storageKey) || '[]')
    } catch {
      rows = null
    }
    if (!Array.isArray(rows)) return
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const rec = row as LiveSessionRecord
      if (!rec.assetId) continue
      sessions.set(String(rec.assetId), { ...rec, assetId: String(rec.assetId) })
    }
  }

  function mergeRemote(rows: unknown, fromTabId?: string): void {
    if (!Array.isArray(rows)) return
    let changed = false
    const seen = new Set<string>()
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const rec = row as LiveSessionRecord
      if (!rec.assetId) continue
      const id = String(rec.assetId)
      seen.add(id)
      const existing = sessions.get(id)
      // Last-write-wins by updatedAt; a remote release removes the row.
      if (!existing || (rec.updatedAt || 0) >= (existing.updatedAt || 0)) {
        sessions.set(id, { ...rec, assetId: id })
        changed = true
      }
    }
    // The sender's snapshot is authoritative for the rows it owns: a row it
    // owned that is absent from the snapshot was released (possibly from
    // another tab), so drop it here too.
    if (fromTabId) {
      for (const [id, existing] of sessions) {
        if (existing.ownerTabId === fromTabId && !seen.has(id)) {
          sessions.delete(id)
          changed = true
        }
      }
    }
    if (changed) emit()
  }

  function onMessage(ev: { data: unknown }): void {
    const msg = ev && (ev.data as { kind?: string; from?: string; rows?: unknown })
    if (!msg || msg.kind !== 'sessions' || msg.from === tabId) return
    mergeRemote(msg.rows, msg.from)
  }

  if (channel) {
    try {
      channel.addEventListener('message', onMessage)
    } catch {
      /* channel */
    }
  }

  hydrate()

  function register(input: Partial<LiveSessionRecord> & { assetId: string }): LiveSessionRecord {
    const assetId = String(input.assetId)
    const ts = now()
    const existing = sessions.get(assetId)
    const row: LiveSessionRecord = {
      ...(existing || {}),
      ...input,
      assetId,
      ownerTabId: tabId,
      startedAt: existing?.startedAt ?? ts,
      updatedAt: ts,
      expiresAt: ts + ttlMs,
      status: input.status ?? existing?.status ?? 'connecting',
    }
    sessions.set(assetId, row)
    commit()
    return { ...row }
  }

  function update(assetId: string, patch: Partial<LiveSessionRecord>): LiveSessionRecord | null {
    const id = String(assetId)
    const existing = sessions.get(id)
    if (!existing) return null
    const ts = now()
    const row: LiveSessionRecord = {
      ...existing,
      ...patch,
      assetId: id,
      ownerTabId: existing.ownerTabId,
      startedAt: existing.startedAt,
      updatedAt: ts,
      expiresAt: ts + ttlMs,
    }
    sessions.set(id, row)
    commit()
    return { ...row }
  }

  function heartbeat(assetId: string): void {
    const id = String(assetId)
    const existing = sessions.get(id)
    if (!existing) return
    const ts = now()
    existing.updatedAt = ts
    existing.expiresAt = ts + ttlMs
    commit()
  }

  function get(assetId: string): LiveSessionRecord | null {
    const row = sessions.get(String(assetId))
    return row ? { ...row } : null
  }

  function activeForAsset(assetId: string): LiveSessionRecord | null {
    const row = sessions.get(String(assetId))
    if (!row || !isActive(row.status)) return null
    if (row.expiresAt <= now()) return null
    return { ...row }
  }

  function list(): LiveSessionRecord[] {
    return snapshot()
  }

  function release(assetId: string): void {
    const id = String(assetId)
    if (!sessions.delete(id)) return
    commit()
  }

  function cleanupExpired(): string[] {
    const ts = now()
    const removed: string[] = []
    for (const [id, row] of sessions) {
      if (row.expiresAt <= ts) {
        sessions.delete(id)
        removed.push(id)
      }
    }
    if (removed.length) commit()
    return removed
  }

  function subscribe(fn: (list: LiveSessionRecord[]) => void): () => void {
    if (typeof fn !== 'function') return () => {}
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  function close(): void {
    if (channel) {
      try {
        channel.removeEventListener('message', onMessage)
      } catch {
        /* channel */
      }
      try {
        channel.close?.()
      } catch {
        /* channel */
      }
    }
    listeners.clear()
  }

  return {
    tabId,
    register,
    update,
    heartbeat,
    get,
    activeForAsset,
    list,
    release,
    cleanupExpired,
    subscribe,
    close,
  }
}
