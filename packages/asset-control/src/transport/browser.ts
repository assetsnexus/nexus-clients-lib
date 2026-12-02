import type { EdgeFetch, SocketLike } from '../types.js'

/** Browser `fetch` adapter for the asset node (CORS allows any origin). */
export function createBrowserFetch(): EdgeFetch {
  return async (url, init) => {
    try {
      const res = await fetch(url, init)
      const text = await res.text()
      let data: unknown = null
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = text
      }
      return { ok: res.ok, status: res.status, data }
    } catch (error) {
      return {
        ok: false,
        status: 0,
        data: null,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }
}

/** Browser `WebSocket` adapter for the metrics/control sockets. */
export function createBrowserSocket(url: string): SocketLike {
  const ws = new WebSocket(url)
  return {
    send: (data) => ws.send(data),
    close: () => ws.close(),
    onMessage: (handler) =>
      ws.addEventListener('message', (ev) => {
        handler(typeof ev.data === 'string' ? ev.data : '')
      }),
    onOpen: (handler) => ws.addEventListener('open', () => handler()),
    onClose: (handler) => ws.addEventListener('close', () => handler()),
  }
}
