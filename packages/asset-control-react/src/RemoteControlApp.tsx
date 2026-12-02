import React, { useEffect, useMemo, useState } from 'react'
import {
  createAssetSession,
  createBrowserFetch,
  createBrowserSocket,
  type CommandSender,
  type EdgeFetch,
  type SessionSnapshot,
  type SocketFactory,
} from '@nexus/asset-control'
import { ConnectWizard } from './connect/ConnectWizard.js'
import { ControlScreen } from './control/ControlScreen.js'
import type { CertTrustAdapter } from './settings/SettingsWizard.js'
import './styles.css'

export type RemoteControlAppProps = {
  assetId: string
  assetName?: string
  /** Region command sender (desktop: bridge.sendCommand). */
  sendCommand: CommandSender
  /** Edge HTTP fetch (defaults to browser fetch). */
  fetchJson?: EdgeFetch
  /** Edge WebSocket factory (defaults to browser WebSocket). */
  openSocket?: SocketFactory
  /** Explicit edge base URL (skips discovery). */
  edgeUrl?: string
  layout?: 'auto' | 'mobile-landscape' | 'desktop'
  /** Desktop passes the bridge's cert-trust store; web/RN may omit it. */
  certTrust?: CertTrustAdapter
  /** Open a route URL in a new window/browser so the user can accept its certificate. */
  onOpenUrl?: (url: string) => void
  /** Force a light/dark palette; omit to inherit the host's `--nx-*` theme. */
  theme?: 'light' | 'dark'
  onExit?: () => void
}

export function RemoteControlApp(props: RemoteControlAppProps): React.ReactElement {
  const fetchJson = useMemo(() => props.fetchJson || createBrowserFetch(), [props.fetchJson])
  const openSocket = useMemo(() => props.openSocket || createBrowserSocket, [props.openSocket])
  const session = useMemo(
    () =>
      createAssetSession({
        assetId: props.assetId,
        sendCommand: props.sendCommand,
        fetchJson,
        openSocket,
        edgeUrl: props.edgeUrl,
      }),
    [props.assetId, props.sendCommand, fetchJson, openSocket, props.edgeUrl],
  )
  const [snapshot, setSnapshot] = useState<SessionSnapshot>(session.getSnapshot())

  useEffect(() => session.subscribe(setSnapshot), [session])
  useEffect(() => {
    void session.resume()
  }, [session])

  return (
    <div className="nac-root" data-nac-theme={props.theme}>
      {snapshot.phase === 'live' ? (
        <ControlScreen
          session={session}
          snapshot={snapshot}
          assetName={props.assetName}
          layout={props.layout}
          certTrust={props.certTrust}
          onOpenUrl={props.onOpenUrl}
          onExit={props.onExit}
        />
      ) : (
        <ConnectWizard
          session={session}
          snapshot={snapshot}
          assetName={props.assetName}
          onOpenUrl={props.onOpenUrl}
          onExit={props.onExit}
        />
      )}
    </div>
  )
}
