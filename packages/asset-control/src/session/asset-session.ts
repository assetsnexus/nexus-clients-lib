import type {
  AssetInstanceLike,
  CameraEntry,
  CommandResult,
  CommandSender,
  ControlAction,
  ControlCatalog,
  ControlEvent,
  EdgeFetch,
  OperationMode,
  RouteCandidate,
  RouteErrorKind,
  RoutingMode,
  SessionSnapshot,
  SocketFactory,
  SocketLike,
} from '../types.js'
import { createSessionCache, type SessionCache } from '../reconnect/session-cache.js'

const DEFAULT_FRESH_MS = 5 * 60 * 1000

export type AssetSessionOptions = {
  assetId: string
  /** Region command sender (desktop: bridge.sendCommand; web: fetch /command). */
  sendCommand: CommandSender
  /** Edge HTTP fetch (asset node allows any origin). */
  fetchJson: EdgeFetch
  /** Open a WebSocket (metrics/control). */
  openSocket: SocketFactory
  /** Explicit edge base URL (skips discovery). */
  edgeUrl?: string
  /** Session cache (localStorage / memory). */
  cache?: SessionCache
  now?: () => number
}

export type AssetSession = {
  getSnapshot(): SessionSnapshot
  subscribe(listener: (snap: SessionSnapshot) => void): () => void
  connect(): Promise<void>
  disconnect(): Promise<void>
  /** Disconnect and connect again (e.g. after pinning a different route). */
  reconnect(): Promise<void>
  resume(): Promise<boolean>
  invoke(actionId: string, value?: number, steps?: unknown[]): Promise<CommandResult>
  publishEvents(events: ControlEvent[]): Promise<CommandResult>
  getCatalog(): Promise<ControlCatalog>
  getCameras(): Promise<CameraEntry[]>
  getMjpegUrl(cameraId: string, opts?: { fps?: number; maxWidth?: number }): string | null
  /** Drive a camera's hardware PTZ (pan/tilt/zoom). */
  ptz(cameraId: string, patch: { pan?: number; tilt?: number; zoom?: number }): Promise<boolean>
  getMetricsSocketUrl(): string | null
  getControlSocketUrl(): string | null
  getBaseUrl(): string | null
  getSessionId(): string | null
  /** Override the edge base URL (skips discovery). */
  setEdgeUrl(url: string | null): void
  /** Routing preference: auto (best), p2p (direct edge), proxy (registry relay). */
  setRoutingMode(mode: RoutingMode): void
  /** Enable/disable a route for selection (persisted). */
  setRouteEnabled(routeId: string, enabled: boolean): void
  /** Re-probe all routes. */
  refreshRoutes(): Promise<void>
  /** Live/control sessions on the asset node (edge `anx.asset.streams.sessions.list`). */
  listSessions(): Promise<Array<Record<string, unknown>>>
}

function normalizeBaseUrl(raw: unknown): string | null {
  if (!raw || typeof raw !== 'string') return null
  const text = raw.trim()
  if (!text) return null
  try {
    const u = new URL(text)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.origin
  } catch {
    return null
  }
}

function endpointToUrl(ep: unknown): string | null {
  if (!ep || typeof ep !== 'object') return null
  const e = ep as Record<string, unknown>
  if (typeof e.url === 'string' && e.url.trim()) return e.url.trim()
  const host = (e.host || e.publicHost) as string | undefined
  const port = e.port as number | string | undefined
  if (!host || !port) return null
  const tls = !!(e.tls || (e.ssl as { enabled?: boolean } | undefined)?.enabled)
  return `${tls ? 'https' : 'http'}://${host}:${port}`
}

/** Collect HTTP(S) edge URLs advertised on the instance. */
export function collectEdgeUrls(instance: AssetInstanceLike | null): string[] {
  if (!instance) return []
  const config = (instance.config || instance) as Record<string, unknown>
  const lists: unknown[] = [
    instance.endpointUrls,
    (instance.metadata as Record<string, unknown> | undefined)?.latestEndpointUrls,
    config.endpointUrls,
    config.endpoints,
    config.endpointsList,
    ((config.endpoints_profile || config.endpointsProfile) as Record<string, unknown> | undefined)?.endpoints,
  ]
  const out: string[] = []
  for (const list of lists) {
    if (!Array.isArray(list)) continue
    for (const ep of list) {
      const url = normalizeBaseUrl(endpointToUrl(ep))
      if (url && !out.includes(url)) out.push(url)
    }
  }
  const restPort = (config.restPort || config.apiPort) as number | string | undefined
  const restHost = (config.restHost || config.apiHost) as string | undefined
  if (restPort && restHost) {
    const url = normalizeBaseUrl(`http://${restHost}:${restPort}`)
    if (url && !out.includes(url)) out.push(url)
  }
  const direct = normalizeBaseUrl(config.assetsNodeUrl || config.edgeUrl || (instance as Record<string, unknown>).edgeUrl)
  if (direct && !out.includes(direct)) out.unshift(direct)
  return out
}

async function edgeCommand(
  fetchJson: EdgeFetch,
  baseUrl: string,
  command: string,
  payload: Record<string, unknown>,
): Promise<CommandResult> {
  const res = await fetchJson(`${baseUrl.replace(/\/$/, '')}/command/${encodeURIComponent(command)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      command,
      payload,
      responseExpected: true,
      requestId: `ac-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
    }),
  })
  const data = (res.data || {}) as Record<string, unknown>
  const responseCode = typeof data.responseCode === 'number' ? data.responseCode : res.status
  const errors = Array.isArray(data.errorObjects) ? (data.errorObjects as Array<Record<string, unknown>>) : []
  return {
    ok: res.ok && responseCode < 400,
    responseCode,
    responseObject: data.responseObject,
    message: res.error || (errors[0]?.message as string) || undefined,
    code: (errors[0]?.code as string) || undefined,
  }
}

function metricsWsUrl(baseUrl: string, sessionId: string): string {
  const u = new URL(baseUrl)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  u.pathname = '/api/streams/metrics/ws'
  u.search = `?sessionId=${encodeURIComponent(sessionId)}`
  return u.toString()
}

function controlWsUrl(baseUrl: string, sessionId: string): string {
  const u = new URL(baseUrl)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  u.pathname = '/api/streams/control/ws'
  u.search = `?sessionId=${encodeURIComponent(sessionId)}`
  return u.toString()
}

function initialSnapshot(assetId: string): SessionSnapshot {
  return {
    phase: 'idle',
    assetId,
    authMode: 'owner',
    route: null,
    routes: [],
    cert: null,
    error: null,
    startedAt: null,
    lastFrameAt: null,
    sessionId: null,
    baseUrl: null,
    mode: 'control',
    banner: null,
    routingMode: 'auto',
    routeSettings: {},
    connectStep: 'idle',
  }
}

function classifyError(res: CommandResult): RouteErrorKind {
  const message = (res.message || '').toLowerCase()
  if (message.includes('cert') || message.includes('ssl') || message.includes('tls')) return 'cert'
  if (res.responseCode === 0) return 'network'
  if (res.responseCode === 401 || res.responseCode === 403) return 'auth'
  return 'http'
}

/** Pick the route to connect on, honouring the routing mode and per-route toggles. */
export function selectRoute(
  routes: RouteCandidate[],
  mode: RoutingMode,
  settings: Record<string, boolean>,
): RouteCandidate | null {
  const enabled = routes.filter((r) => r.reachable && r.url && settings[r.id] !== false)
  if (!enabled.length) return null
  const isP2p = (r: RouteCandidate) => r.kind === 'edge' || r.routeType === 'p2p_direct'
  const isProxy = (r: RouteCandidate) => r.kind === 'registry' || r.routeType === 'registry_relay'
  if (mode === 'p2p') return enabled.find(isP2p) || enabled[0]
  if (mode === 'proxy') return enabled.find(isProxy) || enabled[0]
  return [...enabled].sort((a, b) => (a.latency ?? Infinity) - (b.latency ?? Infinity))[0]
}

export function createAssetSession(options: AssetSessionOptions): AssetSession {
  const now = options.now || (() => Date.now())
  const cache = options.cache || createSessionCache()
  let edgeUrl = options.edgeUrl || null
  let snapshot = initialSnapshot(options.assetId)
  const listeners = new Set<(snap: SessionSnapshot) => void>()
  let metricsSocket: SocketLike | null = null
  let controlSocket: SocketLike | null = null

  function emit(patch: Partial<SessionSnapshot>): void {
    snapshot = { ...snapshot, ...patch }
    for (const fn of listeners) {
      try {
        fn(snapshot)
      } catch {
        /* listener */
      }
    }
  }

  function fail(code: string, message: string): void {
    emit({ phase: 'error', error: { code, message } })
  }

  async function probeRoute(route: RouteCandidate): Promise<RouteCandidate> {
    if (!route.url) return { ...route, reachable: false, errorKind: 'network' }
    const started = now()
    const health = await edgeCommand(options.fetchJson, route.url, 'anx.asset.health', {})
    const latency = now() - started
    if (health.ok) {
      return { ...route, reachable: true, latency, errorKind: undefined, errorMessage: undefined }
    }
    return {
      ...route,
      reachable: false,
      latency,
      errorKind: classifyError(health),
      errorMessage: health.message,
    }
  }

  async function resolveRegistryRoute(instance: AssetInstanceLike | null): Promise<RouteCandidate | null> {
    const registryId = instance?.primaryRegistryId || instance?.hosting?.registryId
    if (!registryId) return null
    try {
      const res = await options.sendCommand('anx.assetsregistry.resolve-public-base', {
        integrationId: registryId,
        assetId: options.assetId,
      })
      const body = (res.responseObject || {}) as { publicBaseUrl?: string }
      const url = normalizeBaseUrl(body.publicBaseUrl)
      return url ? { id: `registry:${url}`, url, kind: 'registry', routeType: 'registry_relay' } : null
    } catch {
      return null
    }
  }

  async function fetchCandidates(baseUrl: string): Promise<RouteCandidate[]> {
    const res = await edgeCommand(options.fetchJson, baseUrl, 'anx.asset.streams.routes.candidates', {})
    const body = (res.responseObject || {}) as { candidates?: Array<Record<string, unknown>> }
    const rows = Array.isArray(body.candidates) ? body.candidates : []
    return rows
      .map((c) => {
        const routeType = String(c.routeType || c.route_type || '')
        return {
          id: String(c.routeId || c.route_id || c.url || ''),
          url: typeof c.url === 'string' ? c.url : undefined,
          routeType,
          state: typeof c.state === 'string' ? c.state : undefined,
          priorityWeight: typeof c.priorityWeight === 'number' ? c.priorityWeight : undefined,
          protocol: typeof c.protocol === 'string' ? c.protocol : undefined,
          transport: typeof c.transport === 'string' ? c.transport : undefined,
          kind: routeType.includes('registry') ? 'registry' : 'edge',
        } satisfies RouteCandidate
      })
      .filter((r) => !!r.url)
  }

  async function discoverRoutes(instance: AssetInstanceLike | null): Promise<RouteCandidate[]> {
    const instanceUrls = [edgeUrl, ...collectEdgeUrls(instance)]
      .map(normalizeBaseUrl)
      .filter((u): u is string => !!u)
    const initial: RouteCandidate[] = [...new Set(instanceUrls)].map((url) => ({
      id: url,
      url,
      kind: 'edge',
      routeType: 'p2p_direct',
    }))
    const registry = await resolveRegistryRoute(instance)
    if (registry) initial.push(registry)
    const probed = await Promise.all(initial.map(probeRoute))
    const reachable = probed.find((r) => r.reachable && r.url)
    if (reachable?.url) {
      const candidates = await fetchCandidates(reachable.url)
      const known = new Set(probed.map((r) => r.url))
      const extra = candidates.filter((c) => c.url && !known.has(c.url))
      const probedExtra = await Promise.all(extra.map(probeRoute))
      return [...probed, ...probedExtra]
    }
    return probed
  }

  async function issueToken(): Promise<{ token: string | null; mode: 'control' | 'view'; banner: string | null; denied: boolean; error?: string }> {
    const tryIssue = async (mode: 'control' | 'view') => {
      const res = await options.sendCommand('anx.asset.stream.session.token.issue', {
        assetInstanceId: options.assetId,
        mode,
        grantSource: 'desktop',
      })
      const body = (res.responseObject || {}) as Record<string, unknown>
      if (res.responseCode === 200 && typeof body.token === 'string' && body.token) {
        return { token: body.token, mode: (body.mode as 'control' | 'view') || mode }
      }
      return { token: null, mode, code: res.code, message: res.message }
    }
    const control = await tryIssue('control')
    if (control.token) return { token: control.token, mode: 'control', banner: null, denied: false }
    if (control.code === 'CONTROL_NOT_GRANTED') {
      const view = await tryIssue('view')
      if (view.token) {
        return {
          token: view.token,
          mode: 'view',
          banner: 'Control denied — connected in view-only mode',
          denied: false,
        }
      }
      return { token: null, mode: 'view', banner: null, denied: true, error: view.message }
    }
    return { token: null, mode: 'control', banner: null, denied: true, error: control.message }
  }

  async function connect(): Promise<void> {
    if (snapshot.phase === 'live' || snapshot.phase === 'connecting') return
    emit({ phase: 'connecting', connectStep: 'discovering', error: null, startedAt: now() })
    try {
      const instanceRes = await options.sendCommand('anx.asset.instance.get', { id: options.assetId })
      const instance = (instanceRes.responseObject || null) as AssetInstanceLike | null
      const routes = await discoverRoutes(instance)
      const selected = selectRoute(routes, snapshot.routingMode, snapshot.routeSettings)
      emit({ routes, route: selected, baseUrl: selected?.url || null })
      if (!selected?.url) {
        fail(
          'NO_ROUTE',
          'No reachable asset node route. Open a route to accept its certificate, then retry.',
        )
        return
      }

      emit({ connectStep: 'token' })
      const issued = await issueToken()
      if (!issued.token) {
        fail(issued.denied ? 'TOKEN_DENIED' : 'TOKEN_FAILED', issued.error || 'Stream session token issue failed.')
        return
      }
      emit({ connectStep: selected.kind === 'registry' ? 'waiting' : 'session' })
      const created = await edgeCommand(options.fetchJson, selected.url, 'anx.asset.streams.session.create', {
        session_token: issued.token,
        transport: 'websocket',
        relay: selected.kind === 'registry',
      })
      const body = (created.responseObject || {}) as Record<string, unknown>
      const sessionId = (body.session_id || body.sessionId) as string | undefined
      if (!created.ok || !sessionId) {
        fail('SESSION_FAILED', created.message || `session.create failed (${created.responseCode})`)
        return
      }
      emit({
        phase: 'live',
        connectStep: 'connected',
        sessionId,
        mode: issued.mode,
        banner: issued.banner,
        error: null,
      })
      cache.save(options.assetId, {
        assetId: options.assetId,
        baseUrl: selected.url,
        sessionId,
        mode: issued.mode,
        savedAt: now(),
        routingMode: snapshot.routingMode,
        routeSettings: snapshot.routeSettings,
      })
    } catch (e) {
      emit({ connectStep: 'idle' })
      fail('CONNECT_FAILED', e instanceof Error ? e.message : String(e))
    }
  }

  async function reconnect(): Promise<void> {
    await disconnect()
    await connect()
  }

  async function resume(): Promise<boolean> {
    const record = cache.load(options.assetId)
    if (!record) return false
    if (now() - record.savedAt > DEFAULT_FRESH_MS) {
      cache.clear(options.assetId)
      return false
    }
    emit({
      phase: 'live',
      baseUrl: record.baseUrl,
      sessionId: record.sessionId,
      mode: record.mode,
      startedAt: record.savedAt,
      routingMode: record.routingMode || 'auto',
      routeSettings: record.routeSettings || {},
    })
    return true
  }

  async function listSessions(): Promise<Array<Record<string, unknown>>> {
    if (!snapshot.baseUrl) return []
    const res = await edgeCommand(options.fetchJson, snapshot.baseUrl, 'anx.asset.streams.sessions.list', {})
    const body = (res.responseObject || {}) as { sessions?: Array<Record<string, unknown>> }
    return Array.isArray(body.sessions) ? body.sessions : []
  }

  async function refreshRoutes(): Promise<void> {
    const instanceRes = await options.sendCommand('anx.asset.instance.get', { id: options.assetId })
    const instance = (instanceRes.responseObject || null) as AssetInstanceLike | null
    const routes = await discoverRoutes(instance)
    emit({ routes })
  }

  function setRoutingMode(mode: RoutingMode): void {
    emit({ routingMode: mode })
    const record = cache.load(options.assetId)
    if (record) cache.save(options.assetId, { ...record, routingMode: mode })
  }

  function setRouteEnabled(routeId: string, enabled: boolean): void {
    const routeSettings = { ...snapshot.routeSettings, [routeId]: enabled }
    emit({ routeSettings })
    const record = cache.load(options.assetId)
    if (record) cache.save(options.assetId, { ...record, routeSettings })
  }

  async function disconnect(): Promise<void> {
    try {
      metricsSocket?.close()
    } catch {
      /* ignore */
    }
    try {
      controlSocket?.close()
    } catch {
      /* ignore */
    }
    metricsSocket = null
    controlSocket = null
    cache.clear(options.assetId)
    emit({ phase: 'idle', sessionId: null, baseUrl: null, error: null })
  }

  async function invoke(actionId: string, value?: number, steps?: unknown[]): Promise<CommandResult> {
    return options.sendCommand('anx.asset.control.invoke', {
      assetId: options.assetId,
      actionId,
      value,
      steps,
      sessionId: snapshot.sessionId || undefined,
    })
  }

  async function publishEvents(events: ControlEvent[]): Promise<CommandResult> {
    if (!snapshot.baseUrl) {
      return { ok: false, responseCode: 0, responseObject: null, message: 'Not connected' }
    }
    const res = await options.fetchJson(`${snapshot.baseUrl.replace(/\/$/, '')}/api/streams/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        assetId: options.assetId,
        events: events.map((e) => ({
          interfaceType: e.interfaceType,
          control: e.control,
          value: Number(e.value),
          sessionId: e.sessionId || snapshot.sessionId || undefined,
          source: e.source || 'desktop',
          controllerId: e.controllerId || undefined,
          padIndex: e.padIndex != null ? Number(e.padIndex) : undefined,
        })),
      }),
    })
    return { ok: res.ok, responseCode: res.status, responseObject: res.data }
  }

  async function getCatalog(): Promise<ControlCatalog> {
    const listRes = await options.sendCommand('anx.asset.control.actions.list', { assetId: options.assetId })
    const listBody = (listRes.responseObject || {}) as Record<string, unknown>
    const actions = Array.isArray(listBody.actions) ? (listBody.actions as ControlAction[]) : []
    let controllerMappings: Record<string, unknown> = {}
    let remoteControl: Record<string, unknown> = {}
    let operationModes: OperationMode[] = []
    let defaultModeId = 'default'
    try {
      const cfgRes = await options.sendCommand('anx.asset.device.get-config', { assetId: options.assetId })
      const root = (cfgRes.responseObject || {}) as Record<string, unknown>
      const cfg = (root.config || root) as Record<string, unknown>
      controllerMappings = (cfg.controller_mappings || cfg.controllerMappings || {}) as Record<string, unknown>
      remoteControl = (cfg.remote_control || cfg.remoteControl || {}) as Record<string, unknown>
      const modes = controllerMappings.operationModes
      if (Array.isArray(modes)) operationModes = modes as OperationMode[]
      if (typeof controllerMappings.defaultModeId === 'string') defaultModeId = controllerMappings.defaultModeId
    } catch {
      /* config optional */
    }
    return {
      actions,
      operationModes,
      defaultModeId,
      controllerMappings,
      remoteControl,
      supportedInterfaces: Array.isArray(controllerMappings.supportedInterfaces)
        ? (controllerMappings.supportedInterfaces as string[])
        : [],
      source: actions.length ? 'anx.asset.control.actions.list' : 'none',
    }
  }

  async function getCameras(): Promise<CameraEntry[]> {
    if (!snapshot.baseUrl) return []
    const res = await options.fetchJson(`${snapshot.baseUrl.replace(/\/$/, '')}/api/cameras`)
    const data = res.data as unknown
    if (Array.isArray(data)) return data as CameraEntry[]
    if (data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).cameras)) {
      return (data as Record<string, unknown>).cameras as CameraEntry[]
    }
    return []
  }

  function getMjpegUrl(cameraId: string, opts: { fps?: number; maxWidth?: number } = {}): string | null {
    if (!snapshot.baseUrl || !cameraId) return null
    const u = new URL('/api/streams/mjpeg', snapshot.baseUrl)
    u.searchParams.set('camera', cameraId)
    if (opts.fps) u.searchParams.set('fps', String(opts.fps))
    if (opts.maxWidth) u.searchParams.set('max_width', String(opts.maxWidth))
    return u.toString()
  }

  async function ptz(
    cameraId: string,
    patch: { pan?: number; tilt?: number; zoom?: number },
  ): Promise<boolean> {
    if (!snapshot.baseUrl || !cameraId) return false
    const res = await options.fetchJson(
      `${snapshot.baseUrl.replace(/\/$/, '')}/api/cameras/${encodeURIComponent(cameraId)}/ptz`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(patch),
      },
    )
    return res.ok
  }

  function getMetricsSocketUrl(): string | null {
    if (!snapshot.baseUrl || !snapshot.sessionId) return null
    return metricsWsUrl(snapshot.baseUrl, snapshot.sessionId)
  }

  function getControlSocketUrl(): string | null {
    if (!snapshot.baseUrl || !snapshot.sessionId) return null
    return controlWsUrl(snapshot.baseUrl, snapshot.sessionId)
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    connect,
    disconnect,
    reconnect,
    resume,
    invoke,
    publishEvents,
    getCatalog,
    getCameras,
    getMjpegUrl,
    ptz,
    getMetricsSocketUrl,
    getControlSocketUrl,
    getBaseUrl: () => snapshot.baseUrl,
    getSessionId: () => snapshot.sessionId,
    setEdgeUrl(url) {
      edgeUrl = url && url.trim() ? url.trim() : null
    },
    setRoutingMode,
    setRouteEnabled,
    refreshRoutes,
    listSessions,
  }
}
