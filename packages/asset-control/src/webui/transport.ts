import {
  normalizeCommandResult,
  type WebUiCommandResult,
  type WebUiCommandSender,
  type WebUiMode,
  type WebUiTransport,
} from './protocol.js'

/** Minimal edge display SDK surface (`window.anxDisplay`). */
export type EdgeDisplaySdk = {
  command: (command: string, payload?: Record<string, unknown>) => Promise<unknown> | unknown
}

/**
 * Region transport: the host already has a Nexus session, so it forwards the
 * webview's commands through its normal command sender (portal `apiClient`,
 * desktop `bridge.sendCommand`, app `apiClient`).
 */
export function createRegionTransport(
  sender: WebUiCommandSender,
  options: { assetId?: string } = {},
): WebUiTransport {
  return async (command, payload) => {
    try {
      // OEM sidecar commands have no region handler; forward them to the live
      // edge through the region's edge-command proxy.
      if (command.startsWith('anx.oem.') && options.assetId) {
        return normalizeCommandResult(
          await sender('anx.asset.instance.edge-command', {
            assetInstanceId: options.assetId,
            command,
            payload: payload || {},
            forceLive: true,
          }),
        )
      }
      return normalizeCommandResult(await sender(command, payload || {}))
    } catch (err) {
      return {
        ok: false,
        responseCode: 0,
        responseObject: null,
        message: err instanceof Error ? err.message : String(err),
      }
    }
  }
}

/**
 * Edge transport: the display SDK already carries the display-role token and
 * talks to the local node. The host only forwards.
 */
export function createEdgeTransport(display: EdgeDisplaySdk): WebUiTransport {
  return async (command, payload) => {
    try {
      return normalizeCommandResult(await display.command(command, payload || {}))
    } catch (err) {
      return {
        ok: false,
        responseCode: 0,
        responseObject: null,
        message: err instanceof Error ? err.message : String(err),
      }
    }
  }
}

/**
 * Resolve the transport for a mode. `registry` is the same rail as `region`
 * (the region proxies whitelisted registry reads); `inline`/`standalone` are
 * handled by the bundle itself, not the host.
 */
export function resolveTransport(input: {
  mode: WebUiMode
  sender?: WebUiCommandSender
  display?: EdgeDisplaySdk
}): WebUiTransport {
  if (input.mode === 'edge' && input.display) return createEdgeTransport(input.display)
  if (input.sender) return createRegionTransport(input.sender)
  return async () => ({
    ok: false,
    responseCode: 0,
    responseObject: null,
    message: 'no transport configured',
  })
}

/**
 * Metrics/state commands must come from the registry or the edge — never the
 * region. The region is only auth, contracts and registry discovery.
 */
const METRICS_STATE_PREFIXES = [
  'anx.asset.metrics.',
  'anx.asset.status',
  'anx.asset.health',
  'anx.asset.info',
  'anx.asset.diagnostics.',
]

export function isMetricsStateCommand(command: string): boolean {
  return METRICS_STATE_PREFIXES.some((prefix) => command.startsWith(prefix))
}

async function callNode(
  baseUrl: string,
  command: string,
  payload: Record<string, unknown> | undefined,
  token: string | null | undefined,
  fetchImpl: typeof fetch,
): Promise<WebUiCommandResult> {
  try {
    const res = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/command/${encodeURIComponent(command)}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        command,
        payload: payload || {},
        responseExpected: true,
        ...(token ? { identity: { token } } : {}),
      }),
    })
    const body = await res.json().catch(() => null)
    return normalizeCommandResult({ ...(body as object), ok: res.ok })
  } catch (err) {
    return {
      ok: false,
      responseCode: 0,
      responseObject: null,
      message: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * The asset webview transport:
 * - metrics/state → the edge (live) or the registry (twin), directly;
 * - everything else (auth, contracts, offers, jobs, discovery) → the region.
 * OEM `anx.oem.*` commands are wrapped in the region edge-command proxy.
 */
export function createAssetWebUiTransport(input: {
  regionSender: WebUiCommandSender
  /** The assets-node (edge or registry) base URL. When set, ALL commands go
   *  there; the node serves metrics/state/control locally and proxies the rest
   *  to the region. This is the preferred rail. */
  nodeBaseUrl?: string | null
  registryBaseUrl?: string | null
  edgeBaseUrl?: string | null
  token?: string | null
  assetId?: string
  fetchImpl?: typeof fetch
}): WebUiTransport {
  const region = createRegionTransport(input.regionSender, { assetId: input.assetId })
  const fetchImpl = input.fetchImpl || (typeof fetch !== 'undefined' ? fetch : undefined)
  const nodeBase = input.nodeBaseUrl || input.edgeBaseUrl || input.registryBaseUrl
  return async (command, payload) => {
    // Preferred: the webview talks to the assets-node directly. The node owns
    // metrics/state/control and proxies contracts/jobs/auth to the region.
    if (nodeBase && fetchImpl) {
      return callNode(nodeBase, command, payload, input.token, fetchImpl)
    }
    // Fallback (no node endpoint): metrics/state → registry/edge, rest → region.
    if (isMetricsStateCommand(command)) {
      const base = input.edgeBaseUrl || input.registryBaseUrl
      if (!base || !fetchImpl) {
        return {
          ok: false,
          responseCode: 0,
          responseObject: null,
          message: 'no registry/edge endpoint for metrics',
        }
      }
      return callNode(base, command, payload, input.token, fetchImpl)
    }
    return region(command, payload)
  }
}

export type { WebUiCommandResult, WebUiCommandSender, WebUiTransport }
