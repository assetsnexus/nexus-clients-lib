import type { CameraEntry, EdgeFetch } from '../types.js'

export type CameraStreamClient = {
  list(): Promise<CameraEntry[]>
  mjpegUrl(cameraId: string, opts?: { fps?: number; maxWidth?: number }): string | null
  ptz(cameraId: string, patch: { pan?: number; tilt?: number; zoom?: number }): Promise<boolean>
}

export function createCameraStreamClient(opts: {
  baseUrl: string | null
  fetchJson: EdgeFetch
}): CameraStreamClient {
  return {
    async list() {
      if (!opts.baseUrl) return []
      const res = await opts.fetchJson(`${opts.baseUrl.replace(/\/$/, '')}/api/cameras`)
      const data = res.data as unknown
      if (Array.isArray(data)) return data as CameraEntry[]
      if (data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).cameras)) {
        return (data as Record<string, unknown>).cameras as CameraEntry[]
      }
      return []
    },
    mjpegUrl(cameraId, o = {}) {
      if (!opts.baseUrl || !cameraId) return null
      const u = new URL('/api/streams/mjpeg', opts.baseUrl)
      u.searchParams.set('camera', cameraId)
      if (o.fps) u.searchParams.set('fps', String(o.fps))
      if (o.maxWidth) u.searchParams.set('max_width', String(o.maxWidth))
      return u.toString()
    },
    async ptz(cameraId, patch) {
      if (!opts.baseUrl || !cameraId) return false
      const res = await opts.fetchJson(`${opts.baseUrl.replace(/\/$/, '')}/api/cameras/${encodeURIComponent(cameraId)}/ptz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(patch),
      })
      return res.ok
    },
  }
}
