/**
 * Cross-tab MJPEG stream hub.
 *
 * A remote asset has limited uplink. Opening the same camera in several videos
 * (main view, preview cards, the VR cones, a popped-out window) must never mean
 * several connections to the edge — and never one per browser tab either.
 *
 * This hub keeps exactly one fetch per stream key:
 *  - inside a tab, every subscriber shares one reader and the latest frame,
 *  - across tabs, one tab is elected owner (BroadcastChannel heartbeat) and
 *    forwards frames to the others; if the owner disappears, a follower takes
 *    over.
 *
 * Frames are transferred as ArrayBuffers; each subscriber turns them into a
 * Blob URL itself (object URLs are per-document).
 */

export type SharedFrameHandler = (jpeg: ArrayBuffer) => void

export type SharedStreamHubOptions = {
  /** Channel name prefix; one channel per stream key. */
  channelPrefix?: string
  /** How long to wait for an owner before claiming ownership (ms). */
  claimDelayMs?: number
  /** Owner heartbeat period (ms). */
  heartbeatMs?: number
  /** Owner silence after which a follower re-elects (ms). */
  ownerTimeoutMs?: number
  /** Injectable for tests. */
  now?: () => number
  /** Injectable for tests; defaults to the global BroadcastChannel. */
  createChannel?: (name: string) => BroadcastChannelLike | null
}

export type BroadcastChannelLike = {
  postMessage: (msg: unknown) => void
  addEventListener: (type: 'message', cb: (ev: { data: unknown }) => void) => void
  removeEventListener: (type: 'message', cb: (ev: { data: unknown }) => void) => void
  close?: () => void
}

type Subscriber = { onFrame: SharedFrameHandler }

type Entry = {
  key: string
  url: string
  subscribers: Set<Subscriber>
  channel: BroadcastChannelLike | null
  isOwner: boolean
  controller: AbortController | null
  claimTimer: ReturnType<typeof setTimeout> | null
  heartbeatTimer: ReturnType<typeof setInterval> | null
  lastOwnerAt: number
  seq: number
  lastFrame: ArrayBuffer | null
}

const DEFAULT_CHANNEL_PREFIX = 'anx-mjpeg-hub'

export function createSharedMjpegHub(options: SharedStreamHubOptions = {}) {
  const channelPrefix = options.channelPrefix || DEFAULT_CHANNEL_PREFIX
  const claimDelayMs = options.claimDelayMs ?? 150
  const heartbeatMs = options.heartbeatMs ?? 1000
  const ownerTimeoutMs = options.ownerTimeoutMs ?? 3000
  const now = options.now ?? (() => Date.now())
  const createChannel =
    options.createChannel ??
    ((name: string): BroadcastChannelLike | null => {
      try {
        return typeof BroadcastChannel !== 'undefined' ? (new BroadcastChannel(name) as unknown as BroadcastChannelLike) : null
      } catch (_) {
        return null
      }
    })

  const entries = new Map<string, Entry>()

  function channelName(key: string): string {
    return `${channelPrefix}:${key}`
  }

  function ensure(key: string, url: string): Entry {
    let entry = entries.get(key)
    if (entry) {
      entry.url = url
      return entry
    }
    entry = {
      key,
      url,
      subscribers: new Set(),
      channel: createChannel(channelName(key)),
      isOwner: false,
      controller: null,
      claimTimer: null,
      heartbeatTimer: null,
      lastOwnerAt: 0,
      seq: 0,
      lastFrame: null,
    }
    entries.set(key, entry)
    if (entry.channel) {
      entry.channel.addEventListener('message', (ev) => onChannelMessage(entry as Entry, ev.data))
    }
    return entry
  }

  function onChannelMessage(entry: Entry, raw: unknown): void {
    const msg = raw as { type?: string; key?: string; seq?: number; data?: ArrayBuffer } | null
    if (!msg || msg.key !== entry.key) return
    if (msg.type === 'owner') {
      entry.lastOwnerAt = now()
      if (entry.isOwner) {
        // Two owners: the one with the lower seq keeps it. Deterministic and
        // cheap — the loser just stops fetching.
        if ((msg.seq ?? 0) < entry.seq) stopOwner(entry)
      }
      return
    }
    if (msg.type === 'frame' && msg.data) {
      entry.lastOwnerAt = now()
      entry.lastFrame = msg.data
      deliver(entry, msg.data)
    }
  }

  function deliver(entry: Entry, frame: ArrayBuffer): void {
    for (const sub of entry.subscribers) {
      try {
        sub.onFrame(frame)
      } catch (_) {
        /* a broken subscriber must not stop the others */
      }
    }
  }

  function startOwner(entry: Entry): void {
    if (entry.isOwner) return
    entry.isOwner = true
    entry.controller = new AbortController()
    entry.heartbeatTimer = setInterval(() => {
      post(entry, { type: 'owner', key: entry.key, seq: entry.seq })
    }, heartbeatMs)
    post(entry, { type: 'owner', key: entry.key, seq: entry.seq })
    void pump(entry)
  }

  function stopOwner(entry: Entry): void {
    entry.isOwner = false
    if (entry.heartbeatTimer) clearInterval(entry.heartbeatTimer)
    entry.heartbeatTimer = null
    if (entry.controller) {
      try {
        entry.controller.abort()
      } catch (_) {
        /* ignore */
      }
      entry.controller = null
    }
  }

  function post(entry: Entry, msg: unknown): void {
    try {
      entry.channel?.postMessage(msg)
    } catch (_) {
      /* ignore */
    }
  }

  async function pump(entry: Entry): Promise<void> {
    const controller = entry.controller
    if (!controller) return
    try {
      const resp = await fetch(entry.url, { signal: controller.signal })
      if (!resp.ok || !resp.body) return
      const reader = resp.body.getReader()
      let buf = new Uint8Array(0)
      for (;;) {
        const { value, done } = await reader.read()
        if (done || !entry.isOwner) break
        if (value && value.length) {
          const merged = new Uint8Array(buf.length + value.length)
          merged.set(buf, 0)
          merged.set(value, buf.length)
          buf = merged
        }
        for (;;) {
          const start = indexOfMarker(buf, 0xff, 0xd8)
          if (start < 0) {
            if (buf.length > 1_000_000) buf = new Uint8Array(0)
            break
          }
          const end = indexOfMarker(buf, 0xff, 0xd9, start + 2)
          if (end < 0) {
            buf = buf.slice(start)
            break
          }
          const jpeg = buf.slice(start, end + 2)
          buf = buf.slice(end + 2)
          entry.seq += 1
          entry.lastFrame = jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength)
          deliver(entry, entry.lastFrame as ArrayBuffer)
          post(entry, { type: 'frame', key: entry.key, seq: entry.seq, data: entry.lastFrame })
        }
      }
    } catch (_) {
      /* aborted or stream ended */
    }
  }

  function indexOfMarker(buf: Uint8Array, a: number, b: number, from = 0): number {
    for (let i = from; i + 1 < buf.length; i += 1) {
      if (buf[i] === a && buf[i + 1] === b) return i
    }
    return -1
  }

  function scheduleClaim(entry: Entry): void {
    if (entry.isOwner || entry.claimTimer) return
    entry.claimTimer = setTimeout(() => {
      entry.claimTimer = null
      if (!entry.subscribers.size) return
      // No owner heartbeat recently → take over.
      if (now() - entry.lastOwnerAt >= ownerTimeoutMs) startOwner(entry)
      else scheduleClaim(entry)
    }, claimDelayMs)
  }

  /**
   * Subscribe to a stream. Returns an unsubscribe function.
   * The first subscriber in a tab starts the fetch; later ones reuse it.
   */
  function subscribe(key: string, url: string, onFrame: SharedFrameHandler): () => void {
    if (!key || !url) return () => {}
    const entry = ensure(key, url)
    const sub: Subscriber = { onFrame }
    entry.subscribers.add(sub)
    if (entry.lastFrame) {
      try {
        onFrame(entry.lastFrame)
      } catch (_) {
        /* ignore */
      }
    }
    if (!entry.isOwner) scheduleClaim(entry)
    return () => {
      entry.subscribers.delete(sub)
      if (entry.subscribers.size === 0) {
        if (entry.claimTimer) clearTimeout(entry.claimTimer)
        entry.claimTimer = null
        stopOwner(entry)
        entry.lastFrame = null
        entries.delete(key)
        try {
          entry.channel?.close?.()
        } catch (_) {
          /* ignore */
        }
      }
    }
  }

  /** Test/introspection helper. */
  function stats(key: string): { subscribers: number; owner: boolean } | null {
    const entry = entries.get(key)
    if (!entry) return null
    return { subscribers: entry.subscribers.size, owner: entry.isOwner }
  }

  return { subscribe, stats }
}
