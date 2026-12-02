import React, { useState } from 'react'
import type { AssetSession, ConnectStep, RouteCandidate, RoutingMode, SessionSnapshot } from '@nexus/asset-control'

export type ConnectWizardProps = {
  session: AssetSession
  snapshot: SessionSnapshot
  assetName?: string
  /** Open a route URL in a new window/browser so the user can accept its certificate. */
  onOpenUrl?: (url: string) => void
  onExit?: () => void
}

const ROUTING_MODES: Array<{ id: RoutingMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'p2p', label: 'P2P only' },
  { id: 'proxy', label: 'Proxy only' },
]

const STEPS: Array<{ id: ConnectStep; label: string }> = [
  { id: 'discovering', label: 'Discovering routes' },
  { id: 'token', label: 'Issuing session token' },
  { id: 'session', label: 'Creating session' },
  { id: 'waiting', label: 'Waiting for edge heartbeat' },
  { id: 'connected', label: 'Connected' },
]

const STEP_ORDER: ConnectStep[] = ['discovering', 'token', 'session', 'waiting', 'connected']

function routeStatus(route: RouteCandidate): { label: string; className: string } {
  if (route.reachable) return { label: 'reachable', className: 'is-ok' }
  switch (route.errorKind) {
    case 'cert':
      return { label: 'certificate error', className: 'is-warn' }
    case 'timeout':
      return { label: 'timeout', className: 'is-bad' }
    case 'auth':
      return { label: 'auth rejected', className: 'is-bad' }
    case 'http':
      return { label: 'HTTP error', className: 'is-bad' }
    case 'mixed-content':
      return { label: 'mixed content', className: 'is-bad' }
    case 'network':
      return {
        label: route.url?.startsWith('https://') ? 'network or certificate' : 'network',
        className: 'is-warn',
      }
    default:
      return { label: 'unreachable', className: 'is-bad' }
  }
}

function ConnectSteps({ step }: { step: ConnectStep }): React.ReactElement {
  const activeIndex = STEP_ORDER.indexOf(step)
  return (
    <ol className="nac-steps" aria-live="polite">
      {STEPS.map((s, index) => {
        const state = index < activeIndex ? 'done' : index === activeIndex ? 'active' : 'pending'
        return (
          <li key={s.id} className={`nac-step is-${state}`}>
            <span className="nac-step-dot" aria-hidden />
            <span className="nac-step-label">{s.label}</span>
          </li>
        )
      })}
    </ol>
  )
}

export function ConnectWizard({ session, snapshot, assetName, onOpenUrl, onExit }: ConnectWizardProps): React.ReactElement {
  const connecting = snapshot.phase === 'connecting'
  const [edgeUrl, setEdgeUrl] = useState('')

  const connect = () => {
    session.setEdgeUrl(edgeUrl.trim() || null)
    void session.connect()
  }

  return (
    <div className="nac-wizard">
      <div className="nac-wizard-card">
        <h2>{assetName || snapshot.assetId}</h2>
        <p className="nac-muted">Remote control</p>

        {snapshot.error ? (
          <div className="nac-error">
            <strong>{snapshot.error.code}</strong>
            <span>{snapshot.error.message}</span>
          </div>
        ) : null}

        {connecting || snapshot.connectStep !== 'idle' ? <ConnectSteps step={snapshot.connectStep} /> : null}

        <label className="nac-field">
          <span>Edge URL (optional — auto-discovered when empty)</span>
          <input
            type="url"
            placeholder="https://anx-asset-robot-01:28480"
            value={edgeUrl}
            onChange={(event) => setEdgeUrl(event.target.value)}
            disabled={connecting}
          />
        </label>

        <div className="nac-routing">
          <span className="nac-muted">Routing</span>
          <div className="nac-segmented">
            {ROUTING_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                className={snapshot.routingMode === mode.id ? 'is-active' : ''}
                onClick={() => session.setRoutingMode(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {snapshot.routes.length ? (
          <ul className="nac-routes nac-routes-scroll">
            {snapshot.routes.map((r) => {
              const status = routeStatus(r)
              const enabled = snapshot.routeSettings[r.id] !== false
              return (
                <li key={r.id} className={status.className}>
                  <label className="nac-route-toggle" title="Include this route">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(event) => session.setRouteEnabled(r.id, event.target.checked)}
                    />
                  </label>
                  <span className="nac-route-url" title={r.errorMessage || r.url}>
                    {r.url}
                  </span>
                  <span className="nac-route-meta">
                    {status.label}
                    {typeof r.latency === 'number' ? ` · ${r.latency}ms` : ''}
                  </span>
                  {onOpenUrl && r.url ? (
                    <button type="button" className="nac-btn" onClick={() => onOpenUrl(String(r.url))} title="Open to accept the certificate">
                      Open
                    </button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="nac-muted">Discovers the asset node route on connect.</p>
        )}

        <div className="nac-wizard-actions">
          <button type="button" className="nac-btn nac-btn-primary" onClick={connect} disabled={connecting}>
            {connecting ? 'Connecting…' : 'Connect'}
          </button>
          <button type="button" className="nac-btn" onClick={() => void session.refreshRoutes()} disabled={connecting}>
            Refresh routes
          </button>
          {onExit ? (
            <button type="button" className="nac-btn" onClick={onExit}>
              Back
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
