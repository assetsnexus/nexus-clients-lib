import React, { useEffect, useState } from 'react'
import {
  createGamepadSource,
  createKeyboardSource,
  type AssetSession,
  type CameraEntry,
  type ControlCatalog,
  type SessionSnapshot,
} from '@nexus/asset-control'
import { useControlSender } from '../hooks/useControlSender.js'
import { useAssetMetrics } from '../hooks/useAssetMetrics.js'
import { useGamepadState } from '../hooks/useGamepadState.js'
import { CameraWidget } from '../widgets/CameraWidget.js'
import { MetricsPopup } from '../widgets/MetricsPopup.js'
import { ActionsPopup } from '../widgets/ActionsPopup.js'
import { BatteryWidget } from '../widgets/BatteryWidget.js'
import { VirtualControllerPad } from '../virtual-controller/VirtualControllerPad.js'
import { SettingsWizard, type CertTrustAdapter } from '../settings/SettingsWizard.js'

export type ControlScreenProps = {
  session: AssetSession
  snapshot: SessionSnapshot
  assetName?: string
  layout?: 'auto' | 'mobile-landscape' | 'desktop'
  certTrust?: CertTrustAdapter
  onOpenUrl?: (url: string) => void
  onExit?: () => void
}

export function ControlScreen({ session, snapshot, assetName, layout, certTrust, onOpenUrl, onExit }: ControlScreenProps): React.ReactElement {
  const send = useControlSender(session)
  const metrics = useAssetMetrics(session)
  const gamepad = useGamepadState()
  const [catalog, setCatalog] = useState<ControlCatalog | null>(null)
  const [cameras, setCameras] = useState<CameraEntry[]>([])
  const [activeCamera, setActiveCamera] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [popup, setPopup] = useState<'metrics' | 'actions' | null>(null)
  const [controllerMode, setControllerMode] = useState<'xbox' | 'auto'>('xbox')
  const [showLabels, setShowLabels] = useState(true)

  const toggleFullscreen = () => {
    if (typeof document === 'undefined') return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.()
  }

  useEffect(() => {
    let cancelled = false
    void session.getCatalog().then((c) => {
      if (!cancelled) setCatalog(c)
    })
    void session.getCameras().then((cams) => {
      if (cancelled) return
      setCameras(cams)
      setActiveCamera(cams[0]?.cameraId || '')
    })
    return () => {
      cancelled = true
    }
  }, [session])

  // Keyboard input (desktop testing + mobile hardware keyboards).
  useEffect(() => {
    const source = createKeyboardSource({ onEvent: (event) => send([event]) })
    source.start()
    return () => source.stop()
  }, [send])

  // USB / Bluetooth gamepads.
  useEffect(() => {
    const source = createGamepadSource({ onEvent: (event) => send([event]) })
    source.start()
    return () => source.stop()
  }, [send])

  return (
    <div className={`nac-control nac-layout-${layout || 'auto'}`}>
      <div className="nac-stage">
        <CameraWidget
          session={session}
          cameras={cameras}
          activeCameraId={activeCamera}
          onSelectCamera={setActiveCamera}
        />

        <header className="nac-hud-top">
          <span className={`nac-mode ${snapshot.mode === 'control' ? 'is-control' : 'is-view'}`}>
            {snapshot.mode === 'control' ? 'Control' : 'View'}
          </span>
          <strong className="nac-title">{assetName || snapshot.assetId}</strong>
          <span className="nac-session">{snapshot.sessionId ? snapshot.sessionId.slice(0, 8) : '—'}</span>
          <span className="nac-spacer" />
          {onExit ? (
            <button type="button" className="nac-hud-btn" onClick={onExit}>
              Back
            </button>
          ) : null}
          <button type="button" className="nac-hud-btn" onClick={() => setPopup('metrics')}>
            Metrics
          </button>
          <button type="button" className="nac-hud-btn" onClick={() => setPopup('actions')}>
            Actions
          </button>
          <button type="button" className="nac-hud-btn" title="Settings" aria-label="Settings" onClick={() => setSettingsOpen(true)}>
            ⚙
          </button>
          <button type="button" className="nac-hud-btn" title="Fullscreen" aria-label="Fullscreen" onClick={toggleFullscreen}>
            ⛶
          </button>
          <button type="button" className="nac-hud-btn" onClick={() => void session.reconnect()}>
            Reconnect
          </button>
          <button type="button" className="nac-hud-btn nac-hud-btn-danger" onClick={() => void session.disconnect()}>
            Disconnect
          </button>
        </header>

        {snapshot.banner ? <div className="nac-banner">{snapshot.banner}</div> : null}

        <BatteryWidget latest={metrics.latest} />

        <div className="nac-ctl-toolbar">
          <button
            type="button"
            className="nac-hud-btn"
            onClick={() => setControllerMode((mode) => (mode === 'xbox' ? 'auto' : 'xbox'))}
            title="Switch controller layout"
          >
            {controllerMode === 'xbox' ? 'Xbox pad' : 'Auto pad'}
          </button>
          <button
            type="button"
            className={`nac-hud-btn ${showLabels ? 'is-active' : ''}`}
            onClick={() => setShowLabels((value) => !value)}
            title="Toggle action labels"
          >
            Labels
          </button>
        </div>

        <VirtualControllerPad
          onEvents={send}
          mode={controllerMode}
          catalog={catalog}
          onInvoke={(id, value) => void session.invoke(id, value)}
          externalState={gamepad}
          showLabels={showLabels}
        />
      </div>

      {popup === 'metrics' ? (
        <MetricsPopup latest={metrics.latest} seriesFor={metrics.seriesFor} onClose={() => setPopup(null)} />
      ) : null}
      {popup === 'actions' ? (
        <ActionsPopup catalog={catalog} onInvoke={(id) => void session.invoke(id)} onClose={() => setPopup(null)} />
      ) : null}

      {settingsOpen ? (
        <SettingsWizard
          session={session}
          snapshot={snapshot}
          certTrust={certTrust}
          onOpenUrl={onOpenUrl}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </div>
  )
}
