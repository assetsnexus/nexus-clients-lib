import React, { useRef, useState } from 'react'
import type { AssetSession, CameraEntry } from '@nexus/asset-control'

export type CameraWidgetProps = {
  session: AssetSession
  cameras: CameraEntry[]
  activeCameraId: string
  onSelectCamera: (id: string) => void
}

type PtzState = { pan: number; tilt: number; zoom: number }

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

export function CameraWidget({ session, cameras, activeCameraId, onSelectCamera }: CameraWidgetProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [ptz, setPtz] = useState<PtzState>({ pan: 180, tilt: 0, zoom: 1 })
  const url = activeCameraId ? session.getMjpegUrl(activeCameraId, { fps: 15 }) : null
  const camera = cameras.find((c) => c.cameraId === activeCameraId)
  const caps = camera?.ptz || null

  const apply = (patch: Partial<PtzState>) => {
    const next: PtzState = {
      pan: clamp(patch.pan ?? ptz.pan, 0, 360),
      tilt: clamp(patch.tilt ?? ptz.tilt, -90, 90),
      zoom: clamp(patch.zoom ?? ptz.zoom, 1, 10),
    }
    setPtz(next)
    if (activeCameraId) void session.ptz(activeCameraId, next)
  }

  const fullscreen = () => {
    const el = containerRef.current
    if (!el) return
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      void el.requestFullscreen?.()
    }
  }

  return (
    <div className="nac-camera" ref={containerRef}>
      {url ? (
        <img className="nac-camera-img" src={url} alt="Asset camera" />
      ) : (
        <div className="nac-camera-empty">No camera</div>
      )}

      <div className="nac-camera-controls">
        {caps?.pan ? (
          <>
            <button type="button" onClick={() => apply({ pan: ptz.pan - 5 })} title="Pan left">
              ◀
            </button>
            <button type="button" onClick={() => apply({ pan: ptz.pan + 5 })} title="Pan right">
              ▶
            </button>
          </>
        ) : null}
        {caps?.tilt ? (
          <>
            <button type="button" onClick={() => apply({ tilt: ptz.tilt - 5 })} title="Tilt up">
              ▲
            </button>
            <button type="button" onClick={() => apply({ tilt: ptz.tilt + 5 })} title="Tilt down">
              ▼
            </button>
          </>
        ) : null}
        {caps?.zoom ? (
          <>
            <button type="button" onClick={() => apply({ zoom: ptz.zoom - 0.5 })} title="Zoom out">
              −
            </button>
            <button type="button" onClick={() => apply({ zoom: ptz.zoom + 0.5 })} title="Zoom in">
              +
            </button>
          </>
        ) : null}
        <button type="button" onClick={fullscreen} title="Fullscreen">
          ⛶
        </button>
      </div>

      {cameras.length > 1 ? (
        <div className="nac-camera-tabs">
          {cameras.map((c) => (
            <button
              key={c.cameraId}
              type="button"
              className={c.cameraId === activeCameraId ? 'is-active' : ''}
              onClick={() => onSelectCamera(c.cameraId)}
            >
              {c.label || c.cameraId}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
