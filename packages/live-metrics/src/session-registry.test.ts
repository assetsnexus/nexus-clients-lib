import { describe, expect, it } from 'vitest'
import {
  createSessionRegistry,
  type BroadcastChannelLike,
  type StorageLike,
} from './session-registry.js'

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k, v) => {
      data.set(k, v)
    },
    removeItem: (k) => {
      data.delete(k)
    },
  }
}

function fakeChannel(): BroadcastChannelLike & {
  sent: unknown[]
  deliver: (msg: unknown) => void
} {
  const listeners = new Set<(ev: { data: unknown }) => void>()
  const sent: unknown[] = []
  return {
    sent,
    postMessage: (msg) => {
      sent.push(msg)
    },
    addEventListener: (_type, cb) => {
      listeners.add(cb)
    },
    removeEventListener: (_type, cb) => {
      listeners.delete(cb)
    },
    deliver: (msg) => {
      for (const cb of listeners) cb({ data: msg })
    },
  }
}

function makeRegistry(overrides: { now?: () => number; ttlMs?: number } = {}) {
  const storage = fakeStorage()
  const channel = fakeChannel()
  let clock = 1000
  const now = overrides.now || (() => clock)
  const registry = createSessionRegistry({
    storage,
    channel,
    now,
    tabId: 'tab-a',
    ttlMs: overrides.ttlMs ?? 1000,
  })
  return {
    registry,
    storage,
    channel,
    advance: (ms: number) => {
      clock += ms
    },
    get clock() {
      return clock
    },
  }
}

describe('session registry', () => {
  it('registers a session owned by the tab and exposes it as active', () => {
    const { registry } = makeRegistry()
    const row = registry.register({
      assetId: 'a1',
      assetName: 'Robot',
      sessionId: 's1',
      baseUrl: 'https://edge',
      status: 'live',
      routeId: 'p2p-1',
      routeUrl: 'https://10.0.0.2:28480',
    })
    expect(row.ownerTabId).toBe('tab-a')
    expect(row.startedAt).toBe(1000)
    expect(row.expiresAt).toBe(2000)
    expect(registry.get('a1')?.routeId).toBe('p2p-1')
    expect(registry.activeForAsset('a1')?.sessionId).toBe('s1')
  })

  it('patches fields and keeps ownership/start time', () => {
    const { registry, advance } = makeRegistry()
    registry.register({ assetId: 'a1', status: 'connecting' })
    advance(10)
    const row = registry.update('a1', {
      status: 'live',
      cameras: [{ cameraId: 'front', label: 'CSI' }],
      metricIds: ['robot.drive.speed_mps'],
      controllerProfileId: 'xbox',
      modelCacheKey: 'bp:rasptank:v3',
    })
    expect(row?.status).toBe('live')
    expect(row?.ownerTabId).toBe('tab-a')
    expect(row?.startedAt).toBe(1000)
    expect(row?.updatedAt).toBe(1010)
    expect(row?.cameras?.[0].cameraId).toBe('front')
    expect(row?.metricIds).toEqual(['robot.drive.speed_mps'])
    expect(row?.controllerProfileId).toBe('xbox')
    expect(row?.modelCacheKey).toBe('bp:rasptank:v3')
  })

  it('update on an unknown asset returns null', () => {
    const { registry } = makeRegistry()
    expect(registry.update('missing', { status: 'live' })).toBeNull()
  })

  it('heartbeat extends expiry so a live session is not dropped', () => {
    const { registry, advance } = makeRegistry({ ttlMs: 1000 })
    registry.register({ assetId: 'a1', status: 'live' })
    advance(900)
    registry.heartbeat('a1')
    advance(900)
    // 1800ms since start, but heartbeat at 900 pushed expiry to 1900.
    expect(registry.activeForAsset('a1')).not.toBeNull()
    expect(registry.cleanupExpired()).toEqual([])
  })

  it('cleanupExpired drops a session that stopped heartbeating', () => {
    const { registry, advance } = makeRegistry({ ttlMs: 1000 })
    registry.register({ assetId: 'a1', status: 'live' })
    advance(1001)
    expect(registry.activeForAsset('a1')).toBeNull()
    expect(registry.cleanupExpired()).toEqual(['a1'])
    expect(registry.get('a1')).toBeNull()
  })

  it('activeForAsset ignores ended/placeholder sessions', () => {
    const { registry } = makeRegistry()
    registry.register({ assetId: 'a1', status: 'ended' })
    registry.register({ assetId: 'a2', status: 'placeholder' })
    expect(registry.activeForAsset('a1')).toBeNull()
    expect(registry.activeForAsset('a2')).toBeNull()
  })

  it('release removes the session and notifies subscribers', () => {
    const { registry } = makeRegistry()
    const seen: number[] = []
    registry.subscribe((list) => seen.push(list.length))
    registry.register({ assetId: 'a1', status: 'live' })
    registry.release('a1')
    expect(registry.get('a1')).toBeNull()
    expect(seen).toEqual([1, 0])
  })

  it('merges a session broadcast by another tab', () => {
    const { registry, channel } = makeRegistry()
    channel.deliver({
      kind: 'sessions',
      from: 'tab-b',
      rows: [
        {
          assetId: 'a9',
          status: 'live',
          ownerTabId: 'tab-b',
          sessionId: 's9',
          baseUrl: 'https://edge',
          routeId: 'p2p-9',
          clusterId: 'c1',
          placementId: 'p1',
          owner: 'page',
          startedAt: 500,
          updatedAt: 900,
          expiresAt: 1900,
        },
      ],
    })
    expect(registry.get('a9')?.ownerTabId).toBe('tab-b')
    expect(registry.activeForAsset('a9')?.routeId).toBe('p2p-9')
    expect(registry.get('a9')?.clusterId).toBe('c1')
    expect(registry.get('a9')?.placementId).toBe('p1')
    expect(registry.get('a9')?.owner).toBe('page')
  })

  it('drops a row the owning tab released (cross-tab close)', () => {
    const { registry, channel } = makeRegistry()
    // Tab B announces two sessions.
    channel.deliver({
      kind: 'sessions',
      from: 'tab-b',
      rows: [
        { assetId: 'a1', status: 'live', ownerTabId: 'tab-b', startedAt: 1, updatedAt: 1, expiresAt: 9999 },
        { assetId: 'a2', status: 'live', ownerTabId: 'tab-b', startedAt: 1, updatedAt: 1, expiresAt: 9999 },
      ],
    })
    expect(registry.get('a1')).not.toBeNull()
    // Tab B releases a1: its next snapshot omits it.
    channel.deliver({
      kind: 'sessions',
      from: 'tab-b',
      rows: [{ assetId: 'a2', status: 'live', ownerTabId: 'tab-b', startedAt: 1, updatedAt: 2, expiresAt: 9999 }],
    })
    expect(registry.get('a1')).toBeNull()
    expect(registry.get('a2')).not.toBeNull()
  })

  it('does not drop a local row when another tab omits it', () => {
    const { registry, channel } = makeRegistry()
    registry.register({ assetId: 'mine', status: 'live' })
    channel.deliver({
      kind: 'sessions',
      from: 'tab-b',
      rows: [{ assetId: 'theirs', status: 'live', ownerTabId: 'tab-b', startedAt: 1, updatedAt: 1, expiresAt: 9999 }],
    })
    // `mine` is owned by this tab, so tab-b's snapshot cannot remove it.
    expect(registry.get('mine')).not.toBeNull()
  })

  it('ignores its own broadcast and keeps the newer row on conflict', () => {
    const { registry, channel } = makeRegistry()
    registry.register({ assetId: 'a1', status: 'live', routeId: 'old' })
    // Own echo is ignored.
    channel.deliver({ kind: 'sessions', from: 'tab-a', rows: [] })
    expect(registry.get('a1')?.routeId).toBe('old')
    // Older remote row does not overwrite the newer local one.
    channel.deliver({
      kind: 'sessions',
      from: 'tab-b',
      rows: [
        {
          assetId: 'a1',
          status: 'live',
          ownerTabId: 'tab-b',
          routeId: 'stale',
          startedAt: 1,
          updatedAt: 1,
          expiresAt: 2,
        },
      ],
    })
    expect(registry.get('a1')?.routeId).toBe('old')
  })

  it('persists to storage and hydrates a fresh registry', () => {
    const storage = fakeStorage()
    const channel = fakeChannel()
    const first = createSessionRegistry({ storage, channel, now: () => 1000, tabId: 'tab-a' })
    first.register({ assetId: 'a1', status: 'live', routeId: 'p2p-1' })
    expect(storage.data.size).toBe(1)

    const second = createSessionRegistry({ storage, channel, now: () => 1000, tabId: 'tab-b' })
    expect(second.get('a1')?.routeId).toBe('p2p-1')
  })

  it('close detaches the channel listener', () => {
    const { registry, channel } = makeRegistry()
    registry.close()
    channel.deliver({
      kind: 'sessions',
      from: 'tab-b',
      rows: [{ assetId: 'a9', status: 'live', ownerTabId: 'tab-b', startedAt: 1, updatedAt: 1, expiresAt: 2 }],
    })
    expect(registry.get('a9')).toBeNull()
  })
})
