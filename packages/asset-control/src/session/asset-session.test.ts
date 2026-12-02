import { describe, expect, it, vi } from 'vitest'
import { createAssetSession, selectRoute } from './asset-session.js'
import type { CommandResult, EdgeFetch, SocketLike } from '../types.js'

function fakeSocket(): SocketLike {
  return {
    send: vi.fn(),
    close: vi.fn(),
    onMessage: vi.fn(),
    onOpen: vi.fn(),
    onClose: vi.fn(),
  }
}

function instanceResult(): CommandResult {
  return {
    ok: true,
    responseCode: 200,
    responseObject: {
      _id: 'a1',
      config: { endpointUrls: [{ url: 'http://edge.test:1234' }] },
    },
  }
}

function tokenResult(): CommandResult {
  return { ok: true, responseCode: 200, responseObject: { token: 'tok', mode: 'control' } }
}

function healthyFetch(): EdgeFetch {
  return vi.fn(async (url: string) => {
    if (url.endsWith('/command/anx.asset.health')) {
      return { ok: true, status: 200, data: { responseCode: 200, responseObject: {} } }
    }
    if (url.endsWith('/command/anx.asset.streams.session.create')) {
      return { ok: true, status: 200, data: { responseCode: 200, responseObject: { session_id: 's1' } } }
    }
    return { ok: true, status: 200, data: {} }
  })
}

describe('selectRoute', () => {
  const routes = [
    { id: 'edge', url: 'http://edge', kind: 'edge', reachable: true, latency: 50 },
    { id: 'registry', url: 'http://registry', kind: 'registry', reachable: true, latency: 10 },
    { id: 'dead', url: 'http://dead', kind: 'edge', reachable: false },
  ]

  it('auto picks the lowest-latency reachable route', () => {
    expect(selectRoute(routes, 'auto', {})?.id).toBe('registry')
  })

  it('p2p prefers the direct edge route', () => {
    expect(selectRoute(routes, 'p2p', {})?.id).toBe('edge')
  })

  it('proxy prefers the registry route', () => {
    expect(selectRoute(routes, 'proxy', {})?.id).toBe('registry')
  })

  it('honours disabled routes', () => {
    expect(selectRoute(routes, 'auto', { registry: false })?.id).toBe('edge')
  })
})

describe('createAssetSession', () => {
  it('connects: discovers the edge, issues a token and creates a session', async () => {
    const sendCommand = vi.fn(async (command: string) =>
      command === 'anx.asset.instance.get' ? instanceResult() : tokenResult(),
    )
    const session = createAssetSession({
      assetId: 'a1',
      sendCommand,
      fetchJson: healthyFetch(),
      openSocket: () => fakeSocket(),
      now: () => 1000,
    })
    await session.connect()
    const snap = session.getSnapshot()
    expect(snap.phase).toBe('live')
    expect(snap.sessionId).toBe('s1')
    expect(snap.baseUrl).toBe('http://edge.test:1234')
    expect(snap.mode).toBe('control')
  })

  it('fails with NO_ROUTE when no edge is reachable', async () => {
    const sendCommand = vi.fn(async () => instanceResult())
    const session = createAssetSession({
      assetId: 'a1',
      sendCommand,
      fetchJson: vi.fn(async () => ({ ok: false, status: 0, data: null })),
      openSocket: () => fakeSocket(),
      now: () => 1000,
    })
    await session.connect()
    expect(session.getSnapshot().phase).toBe('error')
    expect(session.getSnapshot().error?.code).toBe('NO_ROUTE')
  })

  it('publishes control events to /api/streams/control', async () => {
    const sendCommand = vi.fn(async (command: string) =>
      command === 'anx.asset.instance.get' ? instanceResult() : tokenResult(),
    )
    const fetchJson = healthyFetch()
    const session = createAssetSession({
      assetId: 'a1',
      sendCommand,
      fetchJson,
      openSocket: () => fakeSocket(),
      now: () => 1000,
    })
    await session.connect()
    await session.publishEvents([{ interfaceType: 'keyboard', control: 'KeyW', value: 1 }])
    const calls = (fetchJson as unknown as { mock: { calls: unknown[][] } }).mock.calls
    const call = calls.find((c) => String(c[0]).endsWith('/api/streams/control'))
    expect(call).toBeTruthy()
    const body = JSON.parse(String((call?.[1] as { body?: string })?.body))
    expect(body.events[0]).toMatchObject({
      interfaceType: 'keyboard',
      control: 'KeyW',
      value: 1,
      sessionId: 's1',
    })
  })

  it('posts PTZ to /api/cameras/:id/ptz', async () => {
    const sendCommand = vi.fn(async (command: string) =>
      command === 'anx.asset.instance.get' ? instanceResult() : tokenResult(),
    )
    const fetchJson = healthyFetch()
    const session = createAssetSession({
      assetId: 'a1',
      sendCommand,
      fetchJson,
      openSocket: () => fakeSocket(),
      now: () => 1000,
    })
    await session.connect()
    await session.ptz('usb0', { pan: 10 })
    const calls = (fetchJson as unknown as { mock: { calls: unknown[][] } }).mock.calls
    const call = calls.find((c) => String(c[0]).endsWith('/api/cameras/usb0/ptz'))
    expect(call).toBeTruthy()
    expect(JSON.parse(String((call?.[1] as { body?: string })?.body))).toEqual({ pan: 10 })
  })

  it('resumes a fresh cached session', async () => {
    const sendCommand = vi.fn(async (command: string) =>
      command === 'anx.asset.instance.get' ? instanceResult() : tokenResult(),
    )
    const session = createAssetSession({
      assetId: 'a1',
      sendCommand,
      fetchJson: healthyFetch(),
      openSocket: () => fakeSocket(),
      now: () => 1000,
    })
    await session.connect()
    const resumed = await session.resume()
    expect(resumed).toBe(true)
    expect(session.getSnapshot().phase).toBe('live')
  })
})
