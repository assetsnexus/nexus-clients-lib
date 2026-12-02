/** Shared types for the headless asset-control client. */

export type CommandResult = {
  ok: boolean
  responseCode: number
  responseObject: unknown
  message?: string
  code?: string
}

/** Region command sender (desktop: bridge.sendCommand; web: fetch /command). */
export type CommandSender = (
  command: string,
  payload?: Record<string, unknown>,
) => Promise<CommandResult>

/** Edge HTTP fetch (asset node allows any origin). */
export type EdgeFetchResult = { ok: boolean; status: number; data: unknown; error?: string }
export type EdgeFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<EdgeFetchResult>

/** Minimal WebSocket surface (injectable for tests). */
export type SocketLike = {
  send(data: string): void
  close(): void
  onMessage(handler: (data: string) => void): void
  onOpen(handler: () => void): void
  onClose(handler: () => void): void
}

export type SocketFactory = (url: string) => SocketLike

export type RouteErrorKind = 'timeout' | 'network' | 'cert' | 'http' | 'auth' | 'mixed-content'

export type RouteCandidate = {
  id: string
  url?: string
  routeType?: string
  route_type?: string
  kind?: string
  latency?: number
  reachable?: boolean
  role?: string
  isCurrent?: boolean
  state?: string
  priorityWeight?: number
  protocol?: string
  transport?: string
  /** User preference: false disables the route for selection. */
  enabled?: boolean
  errorKind?: RouteErrorKind
  errorMessage?: string
  [key: string]: unknown
}

export type RoutingMode = 'auto' | 'p2p' | 'proxy'

export type CertChallenge = {
  host: string
  subject: string
  issuer: string
  validFrom: string
  validTo: string
  fingerprintSha256: string
  reason: 'self-signed' | 'authority-invalid' | 'name-mismatch' | 'expired'
}

export type SessionPhase =
  | 'idle'
  | 'auth'
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'error'

/** Sub-step of the connect flow, for a dialing-style progress UI. */
export type ConnectStep =
  | 'idle'
  | 'discovering'
  | 'token'
  | 'session'
  | 'waiting'
  | 'connected'

export type SessionSnapshot = {
  phase: SessionPhase
  assetId: string
  authMode: 'owner' | 'contract' | 'job'
  route: RouteCandidate | null
  routes: RouteCandidate[]
  cert: CertChallenge | null
  error: { code: string; message: string } | null
  startedAt: number | null
  lastFrameAt: number | null
  sessionId: string | null
  baseUrl: string | null
  mode: 'control' | 'view'
  banner: string | null
  routingMode: RoutingMode
  /** routeId -> enabled (false disables selection). */
  routeSettings: Record<string, boolean>
  /** Current connect sub-step (dialing-style progress). */
  connectStep: ConnectStep
}

export type AssetInstanceLike = {
  _id?: string
  id?: string
  name?: string
  blueprintId?: string
  status?: string
  registrationStatus?: string
  hosting?: { mode?: string; registryId?: string }
  runtimeState?: {
    activeSide?: string
    edgeLastHeartbeatAt?: number | string | null
    twinLastHeartbeatAt?: number | string | null
  }
  primaryRegistryId?: string
  config?: Record<string, unknown>
  clonedConfigs?: Record<string, unknown>
  endpointUrls?: unknown[]
  metadata?: Record<string, unknown>
  [key: string]: unknown
}

export type ControlAction = {
  id: string
  key?: string
  label?: string
  name?: string
  type?: string
  kind?: string
  requiredCap?: string
  group?: string
  [key: string]: unknown
}

export type OperationMode = {
  id: string
  name?: string
  actions?: Record<string, unknown>
  [key: string]: unknown
}

export type ControlCatalog = {
  actions: ControlAction[]
  operationModes: OperationMode[]
  defaultModeId: string
  controllerMappings: Record<string, unknown>
  remoteControl: Record<string, unknown>
  supportedInterfaces: string[]
  source: string
}

export type ControlEvent = {
  interfaceType: string
  control: string
  value: number
  sessionId?: string
  source?: string
  controllerId?: string
  padIndex?: number
}

export type CameraEntry = {
  cameraId: string
  label?: string
  enabled?: boolean
  streamActive?: boolean
  hardwareOnline?: boolean
  codec?: string | null
  fps?: number | null
  ptz?: { pan?: boolean; tilt?: boolean; zoom?: boolean } | null
  [key: string]: unknown
}
