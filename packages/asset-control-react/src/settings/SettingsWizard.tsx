import React, { useCallback, useEffect, useState } from 'react'
import type { AssetSession, RouteCandidate, RoutingMode, SessionSnapshot } from '@nexus/asset-control'

export type TrustedCertRow = {
  host: string
  fingerprint: string
  subject?: string
  issuer?: string
  validTo?: string | null
}

/** Desktop passes the bridge's cert-trust store; web/RN may omit it. */
export type CertTrustAdapter = {
  list(): Promise<TrustedCertRow[]>
  revoke(host: string, fingerprint?: string): Promise<void>
}

export type SettingsWizardProps = {
  session: AssetSession
  snapshot: SessionSnapshot
  certTrust?: CertTrustAdapter
  /** Open a route URL in a new window/browser so the user can accept its certificate. */
  onOpenUrl?: (url: string) => void
  onClose: () => void
}

type SectionId = 'connection' | 'scene' | 'agents' | 'controls'

const SECTIONS: Array<{ id: SectionId; label: string }> = [
  { id: 'connection', label: 'Connection' },
  { id: 'scene', label: 'Scene room' },
  { id: 'agents', label: 'Agents' },
  { id: 'controls', label: 'Custom controls' },
]

const ROUTING_MODES: Array<{ id: RoutingMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'p2p', label: 'P2P only' },
  { id: 'proxy', label: 'Proxy only' },
]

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

export function SettingsWizard({ session, snapshot, certTrust, onOpenUrl, onClose }: SettingsWizardProps): React.ReactElement {
  const [section, setSection] = useState<SectionId>('connection')

  return (
    <div className="nac-settings">
      <header className="nac-settings-bar">
        <strong>Settings</strong>
        <span className="nac-spacer" />
        <button type="button" className="nac-btn" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="nac-settings-body">
        <nav className="nac-settings-nav">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`nac-settings-nav-item ${section === s.id ? 'is-active' : ''}`}
              onClick={() => setSection(s.id)}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <div className="nac-settings-content">
          {section === 'connection' ? (
            <ConnectionSection session={session} snapshot={snapshot} certTrust={certTrust} onOpenUrl={onOpenUrl} />
          ) : section === 'scene' ? (
            <Placeholder
              title="Scene room"
              body="Solo session by default. Joining a cluster room and loading a cluster into the 3D scene lands with the scene-tools package."
            />
          ) : section === 'agents' ? (
            <Placeholder
              title="Agents"
              body="Invite an agent or people into the 3D scene. Uses the existing room scene-invite rail."
            />
          ) : (
            <Placeholder
              title="Custom controls"
              body="Per-blueprint custom buttons mapped to actions, remembered on this device. Sketched for a later phase."
            />
          )}
        </div>
      </div>
    </div>
  )
}

function ConnectionSection({
  session,
  snapshot,
  certTrust,
  onOpenUrl,
}: {
  session: AssetSession
  snapshot: SessionSnapshot
  certTrust?: CertTrustAdapter
  onOpenUrl?: (url: string) => void
}): React.ReactElement {
  const [certs, setCerts] = useState<TrustedCertRow[]>([])
  const [busy, setBusy] = useState(false)

  const loadCerts = useCallback(async () => {
    if (!certTrust) return
    try {
      setCerts(await certTrust.list())
    } catch {
      setCerts([])
    }
  }, [certTrust])

  useEffect(() => {
    void loadCerts()
  }, [loadCerts])

  const useRoute = async (url: string) => {
    setBusy(true)
    try {
      session.setEdgeUrl(url)
      await session.reconnect()
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (row: TrustedCertRow) => {
    if (!certTrust) return
    setBusy(true)
    try {
      await certTrust.revoke(row.host, row.fingerprint)
      await loadCerts()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="nac-settings-section">
      <h3>Connection</h3>

      <h4>Routing</h4>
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

      <h4>Routes</h4>
      {snapshot.routes.length ? (
        <ul className="nac-routes">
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
                <button type="button" className="nac-btn" disabled={busy} onClick={() => void useRoute(String(r.url))}>
                  Use
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="nac-muted">No routes discovered yet. Connect first, or set an edge URL in the connect step.</p>
      )}
      <button type="button" className="nac-btn" onClick={() => void session.refreshRoutes()}>
        Refresh routes
      </button>

      <h4>Certificate trust</h4>
      {certTrust ? (
        certs.length ? (
          <ul className="nac-routes">
            {certs.map((c) => (
              <li key={`${c.host}|${c.fingerprint}`}>
                <span className="nac-route-url" title={c.fingerprint}>
                  {c.host}
                </span>
                <span className="nac-route-meta">{c.subject || c.issuer || c.fingerprint.slice(0, 16)}</span>
                <button type="button" className="nac-btn nac-btn-danger" disabled={busy} onClick={() => void revoke(c)}>
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="nac-muted">
            No pinned certificates. A self-signed edge raises the desktop trust prompt on first connect; accept it
            there to pin the exact fingerprint. If a route shows a certificate error, use “Open” to accept it in the
            browser, then refresh.
          </p>
        )
      ) : (
        <p className="nac-muted">
          Certificate trust is handled by the host. On desktop, accept the trust prompt on first connect; on web/RN,
          install the region CA.
        </p>
      )}

      <h4>Transport</h4>
      <p className="nac-muted">WebSocket (control + metrics). WebRTC/P2P preference lands with the route picker.</p>
    </div>
  )
}

function Placeholder({ title, body }: { title: string; body: string }): React.ReactElement {
  return (
    <div className="nac-settings-section">
      <h3>{title}</h3>
      <p className="nac-muted">{body}</p>
    </div>
  )
}
