import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSharedMjpegHub } from './shared-stream.js'

/** Minimal MJPEG body: two JPEGs framed as multipart. */
function mjpegBody(frames: number): ReadableStream<Uint8Array> {
  const parts: Uint8Array[] = []
  for (let i = 0; i < frames; i += 1) {
    const jpeg = new Uint8Array([0xff, 0xd8, i, 0xff, 0xd9])
    parts.push(new TextEncoder().encode('--frame\r\n'))
    parts.push(jpeg)
  }
  let i = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i >= parts.length) {
        controller.close()
        return
      }
      controller.enqueue(parts[i])
      i += 1
    },
  })
}

describe('shared MJPEG hub', () => {
  let fetchCalls = 0

  beforeEach(() => {
    fetchCalls = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      fetchCalls += 1
      return { ok: true, body: mjpegBody(2) }
    }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shares one fetch between subscribers in the same tab', async () => {
    const hub = createSharedMjpegHub({ claimDelayMs: 1, ownerTimeoutMs: 0 })
    const a: number[] = []
    const b: number[] = []
    const unsubA = hub.subscribe('cam', 'https://edge/mjpeg', (buf) => a.push(buf.byteLength))
    const unsubB = hub.subscribe('cam', 'https://edge/mjpeg', (buf) => b.push(buf.byteLength))
    await new Promise((r) => setTimeout(r, 60))
    expect(fetchCalls).toBe(1)
    expect(a.length).toBeGreaterThan(0)
    expect(b.length).toBe(a.length)
    expect(hub.stats('cam')).toEqual({ subscribers: 2, owner: true })
    unsubA()
    unsubB()
    expect(hub.stats('cam')).toBeNull()
  })

  it('stops the fetch when the last subscriber leaves', async () => {
    const hub = createSharedMjpegHub({ claimDelayMs: 1, ownerTimeoutMs: 0 })
    const unsub = hub.subscribe('cam', 'https://edge/mjpeg', () => {})
    await new Promise((r) => setTimeout(r, 40))
    expect(fetchCalls).toBe(1)
    unsub()
    expect(hub.stats('cam')).toBeNull()
  })

  it('does not fetch when another tab already owns the stream', async () => {
    // A fake channel that immediately reports an owner from "another tab".
    const listeners: Array<(ev: { data: unknown }) => void> = []
    const fakeChannel = {
      postMessage: () => {},
      addEventListener: (_t: 'message', cb: (ev: { data: unknown }) => void) => listeners.push(cb),
      removeEventListener: () => {},
      close: () => {},
    }
    const hub = createSharedMjpegHub({
      claimDelayMs: 1,
      ownerTimeoutMs: 5000,
      createChannel: () => fakeChannel,
    })
    const unsub = hub.subscribe('cam', 'https://edge/mjpeg', () => {})
    // Another tab announces ownership before our claim timer fires.
    listeners.forEach((cb) => cb({ data: { type: 'owner', key: 'cam', seq: 5 } }))
    await new Promise((r) => setTimeout(r, 40))
    expect(fetchCalls).toBe(0)
    expect(hub.stats('cam')).toEqual({ subscribers: 1, owner: false })
    unsub()
  })
})
