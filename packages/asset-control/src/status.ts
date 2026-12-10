/**
 * Split-face asset status for list surfaces.
 *
 * The left face is the registry (twin) liveness; the right face is the edge
 * heartbeat. The edge face is the important one: it says whether the machine is
 * actually talking to us, and when it is not, why (scheduled downtime,
 * unscheduled outage, registry offline, not registered yet, active alerts).
 *
 * Pure and framework-free so the portal, the Nexus app, the desktop app and
 * partner SDK consumers all render the same status.
 */

export type AssetStatusTone = 'ok' | 'warn' | 'error' | 'unknown'

export type AssetRegistryHealth = 'online' | 'stale' | 'offline' | 'unknown'

export type AssetOffReason =
  | 'scheduled'
  | 'unscheduled'
  | 'registry_offline'
  | 'registry_stale'
  | 'not_registered'
  | 'never_connected'
  | 'error_alerts'
  | null

export interface AssetStatusSignals {
  hostingMode?: 'edge' | 'registry_hosted' | 'virtual' | null
  registrationStatus?: 'unregistered' | 'pending' | 'registered' | null
  status?: 'pre-registered' | 'registered' | 'online' | 'offline' | 'error' | null
  /** Edge heartbeat only. Registry-twin heartbeats are not edge heartbeats. */
  edgeLastHeartbeatAt?: number | string | null
  twinLastHeartbeatAt?: number | string | null
  /** Registry node heartbeat (integration.lastHeartbeatAt), not the twin asset heartbeat. */
  registryLastHeartbeatAt?: number | string | null
  registryLinked?: boolean
  activeAlerts?: number
  errorAlerts?: number
  scheduledOff?: boolean
  scheduledReason?: string | null
  scheduledUntil?: number | string | null
  now?: number
  /** Edge heartbeat online window (default 3 min). */
  edgeFreshMs?: number
  /** Registry heartbeat online window (default 3 min). */
  registryFreshMs?: number
  /** Registry heartbeat stale window (default 15 min). */
  registryStaleMs?: number
}

export interface AssetStatusFace {
  tone: AssetStatusTone
  label: string
  detail: string
  /** Number of standing alerts behind the label (edge face only). */
  alertCount?: number
  /** Label without the alert suffix, for rendering the count as a link. */
  labelPrefix?: string
  /** The alert suffix itself, e.g. "2 alerts". */
  alertLabel?: string
}

export interface AssetSplitFaceStatus {
  registry: AssetStatusFace
  edge: AssetStatusFace
  tone: AssetStatusTone
  offReason: AssetOffReason
  edgeAgeMs: number | null
  edgeOnline: boolean
  registryHealth: AssetRegistryHealth
  scheduledOff: boolean
}

/** Raw batch payload from `anx.asset.instance.status-summary`. */
export interface AssetStatusSummary {
  assetInstanceId: string
  name?: string | null
  blueprintId?: string | null
  hostingMode?: 'edge' | 'registry_hosted' | 'virtual' | null
  registrationStatus?: 'unregistered' | 'pending' | 'registered' | null
  status?: 'pre-registered' | 'registered' | 'online' | 'offline' | 'error' | null
  registry?: {
    linked?: boolean
    id?: string | null
    health?: AssetRegistryHealth
    lastHeartbeatAt?: number | string | null
  } | null
  edge?: {
    lastHeartbeatAt?: number | string | null
    ageMs?: number | null
    online?: boolean
  } | null
  scheduledOff?: boolean
  scheduledReason?: string | null
  scheduledUntil?: number | string | null
  activeAlerts?: number
  errorAlerts?: number
}

export const ASSET_EDGE_FRESH_MS = 3 * 60 * 1000
export const ASSET_REGISTRY_FRESH_MS = 3 * 60 * 1000
export const ASSET_REGISTRY_STALE_MS = 15 * 60 * 1000

/** Minimal instance shape shared by the portal, app and desktop list rows. */
export interface AssetInstanceStatusLike {
  hosting?: { mode?: string | null; registryId?: string | null } | null
  primaryRegistryId?: string | null
  registrationStatus?: 'unregistered' | 'pending' | 'registered' | null
  status?: 'pre-registered' | 'registered' | 'online' | 'offline' | 'error' | null
  lastHeartbeat?: number | string | null
  runtime?: {
    edgeLastHeartbeatAt?: number | string | null
    twinLastHeartbeatAt?: number | string | null
  } | null
  runtimeState?: {
    edgeLastHeartbeatAt?: number | string | null
    twinLastHeartbeatAt?: number | string | null
  } | null
  selfDowntime?: {
    schedules?: Array<{
      returnedAt?: string | null
      shutdownAt?: string
      latestWakeAt?: string
      reason?: string
    }>
  } | null
}

export interface AssetInstanceStatusOptions {
  alerts?: Array<{ resolvedAt?: unknown; severity?: string; state?: string }>
  now?: number
}

function toMs(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const ms = Date.parse(value)
    return Number.isFinite(ms) ? ms : null
  }
  return null
}

/** "9s ago", "3m ago", "2h ago", "4d ago"; "never" when there is no timestamp. */
export function formatAssetAge(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return 'never'
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.round(h / 24)}d ago`
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function registryFace(
  linked: boolean,
  health: AssetRegistryHealth,
  ageMs: number | null,
): AssetStatusFace {
  if (!linked) {
    return { tone: 'unknown', label: 'No registry', detail: 'No Assets Registry is linked to this asset' }
  }
  if (health === 'online') {
    return { tone: 'ok', label: 'Registry online', detail: `Registry heartbeat ${formatAssetAge(ageMs)}` }
  }
  if (health === 'stale') {
    return { tone: 'warn', label: 'Registry stale', detail: `Last registry heartbeat ${formatAssetAge(ageMs)}` }
  }
  if (health === 'offline') {
    return { tone: 'error', label: 'Registry offline', detail: `Last registry heartbeat ${formatAssetAge(ageMs)}` }
  }
  return { tone: 'unknown', label: 'Registry unknown', detail: 'No registry heartbeat reported yet' }
}

function edgeFace(input: {
  edgeOnline: boolean
  edgeAgeMs: number | null
  offReason: AssetOffReason
  scheduledReason?: string | null
  scheduledUntil?: number | string | null
  errorAlerts: number
  activeAlerts: number
}): AssetStatusFace {
  const { edgeOnline, edgeAgeMs, offReason } = input
  if (input.errorAlerts > 0) {
    const alertLabel = edgeOnline
      ? plural(input.errorAlerts, 'alert', 'alerts')
      : plural(input.errorAlerts, 'error alert', 'error alerts')
    const labelPrefix = edgeOnline ? `Edge live · ${formatAssetAge(edgeAgeMs)}` : 'Off'
    return {
      tone: 'error',
      label: `${labelPrefix} · ${alertLabel}`,
      detail:
        `${plural(input.activeAlerts, 'active alert', 'active alerts')} reported by the registry` +
        (edgeOnline ? `; last edge heartbeat ${formatAssetAge(edgeAgeMs)}` : ''),
      alertCount: input.errorAlerts,
      labelPrefix,
      alertLabel,
    }
  }
  if (edgeOnline) {
    if (input.activeAlerts > 0) {
      const alertLabel = plural(input.activeAlerts, 'alert', 'alerts')
      const labelPrefix = `Edge live · ${formatAssetAge(edgeAgeMs)}`
      return {
        tone: 'warn',
        label: `${labelPrefix} · ${alertLabel}`,
        detail: `${plural(input.activeAlerts, 'active warning alert', 'active warning alerts')} reported by the registry`,
        alertCount: input.activeAlerts,
        labelPrefix,
        alertLabel,
      }
    }
    return {
      tone: 'ok',
      label: `Edge live · ${formatAssetAge(edgeAgeMs)}`,
      detail: `Last edge heartbeat ${formatAssetAge(edgeAgeMs)}`,
    }
  }
  switch (offReason) {
    case 'scheduled': {
      const until = toMs(input.scheduledUntil)
      const reason = (input.scheduledReason || '').trim()
      return {
        tone: 'warn',
        label: 'Off · scheduled',
        detail:
          `Scheduled downtime${reason ? ` (${reason})` : ''}` +
          (until != null ? `; expected back ${new Date(until).toISOString()}` : ''),
      }
    }
    case 'error_alerts':
      return {
        tone: 'error',
        label: `Off · ${plural(input.errorAlerts, 'error alert', 'error alerts')}`,
        detail: `${plural(input.activeAlerts, 'active alert', 'active alerts')} reported by the registry`,
      }
    case 'not_registered':
      return {
        tone: 'unknown',
        label: 'Off · not registered',
        detail: 'Register this asset before it can report an edge heartbeat',
      }
    case 'registry_offline':
      return {
        tone: 'error',
        label: 'Off · registry offline',
        detail: 'The registry twin is not heartbeating, so the edge cannot be reached through it',
      }
    case 'registry_stale':
      return {
        tone: 'warn',
        label: 'Off · registry stale',
        detail: 'The registry twin heartbeat is stale; the edge is not reporting either',
      }
    case 'never_connected':
      return {
        tone: 'unknown',
        label: 'Off · never connected',
        detail: 'This asset has never reported an edge heartbeat',
      }
    default:
      return {
        tone: 'warn',
        label: edgeAgeMs == null ? 'Off · unscheduled' : `Off · unscheduled · ${formatAssetAge(edgeAgeMs)}`,
        detail:
          edgeAgeMs == null
            ? 'Unscheduled outage; no edge heartbeat reported'
            : `Unscheduled outage; last edge heartbeat ${formatAssetAge(edgeAgeMs)}`,
      }
  }
}

/**
 * Derive the split-face status from cached signals. No network calls.
 */
export function deriveAssetSplitFace(signals: AssetStatusSignals = {}): AssetSplitFaceStatus {
  const now = signals.now ?? Date.now()
  const edgeFreshMs = signals.edgeFreshMs ?? ASSET_EDGE_FRESH_MS
  const registryFreshMs = signals.registryFreshMs ?? ASSET_REGISTRY_FRESH_MS
  const registryStaleMs = signals.registryStaleMs ?? ASSET_REGISTRY_STALE_MS

  const edgeAt = toMs(signals.edgeLastHeartbeatAt)
  const edgeAgeMs = edgeAt == null ? null : Math.max(0, now - edgeAt)
  const edgeOnline = edgeAgeMs != null && edgeAgeMs <= edgeFreshMs

  const registryAt = toMs(signals.registryLastHeartbeatAt)
  const registryLinked =
    signals.registryLinked ??
    (registryAt != null || signals.hostingMode === 'registry_hosted')
  let registryHealth: AssetRegistryHealth = 'unknown'
  let registryAgeMs: number | null = null
  if (registryLinked && registryAt != null) {
    registryAgeMs = Math.max(0, now - registryAt)
    registryHealth =
      registryAgeMs <= registryFreshMs ? 'online' : registryAgeMs <= registryStaleMs ? 'stale' : 'offline'
  }

  const registered =
    signals.registrationStatus === 'registered' || signals.status === 'online'
  const scheduledOff = signals.scheduledOff === true
  const activeAlerts = Math.max(0, signals.activeAlerts ?? 0)
  const errorAlerts = Math.max(0, signals.errorAlerts ?? 0)

  let offReason: AssetOffReason = null
  if (!edgeOnline) {
    if (scheduledOff) offReason = 'scheduled'
    else if (errorAlerts > 0) offReason = 'error_alerts'
    else if (!registered) offReason = 'not_registered'
    else if (registryHealth === 'offline') offReason = 'registry_offline'
    else if (registryHealth === 'stale') offReason = 'registry_stale'
    else if (edgeAt == null) offReason = 'never_connected'
    else offReason = 'unscheduled'
  }

  const registry = registryFace(registryLinked, registryHealth, registryAgeMs)

  // A virtual asset has no edge by design; the registry twin is the asset.
  if (signals.hostingMode === 'virtual' && !edgeOnline) {
    const edge: AssetStatusFace = {
      tone: 'unknown',
      label: 'No edge (virtual)',
      detail: 'This asset runs on the registry twin only',
    }
    const tone: AssetStatusTone =
      registry.tone === 'ok' ? 'ok' : registry.tone === 'unknown' ? 'unknown' : registry.tone
    return {
      registry,
      edge,
      tone,
      offReason: null,
      edgeAgeMs: null,
      edgeOnline: false,
      registryHealth,
      scheduledOff: false,
    }
  }

  const edge = edgeFace({
    edgeOnline,
    edgeAgeMs,
    offReason,
    scheduledReason: signals.scheduledReason,
    scheduledUntil: signals.scheduledUntil,
    errorAlerts,
    activeAlerts,
  })

  let tone: AssetStatusTone = 'unknown'
  if (edge.tone === 'error') tone = 'error'
  else if (edge.tone === 'warn' || registry.tone === 'warn') tone = 'warn'
  else if (edge.tone === 'ok') tone = registry.tone === 'error' ? 'warn' : 'ok'
  else tone = registry.tone === 'error' ? 'error' : 'unknown'

  return {
    registry,
    edge,
    tone,
    offReason,
    edgeAgeMs,
    edgeOnline,
    registryHealth,
    scheduledOff,
  }
}

/** Map the batch command payload to the pure signals. */
export function deriveAssetStatusFromSummary(
  summary: AssetStatusSummary,
  now: number = Date.now(),
): AssetSplitFaceStatus {
  return deriveAssetSplitFace({
    hostingMode: summary.hostingMode ?? null,
    registrationStatus: summary.registrationStatus ?? null,
    status: summary.status ?? null,
    edgeLastHeartbeatAt: summary.edge?.lastHeartbeatAt ?? null,
    registryLastHeartbeatAt: summary.registry?.lastHeartbeatAt ?? null,
    registryLinked: summary.registry?.linked,
    activeAlerts: summary.activeAlerts,
    errorAlerts: summary.errorAlerts,
    scheduledOff: summary.scheduledOff,
    scheduledReason: summary.scheduledReason,
    scheduledUntil: summary.scheduledUntil,
    now,
  })
}

/**
 * Derive the split-face status from a cached list row (no status-summary
 * command). Useful as an immediate fallback and for clients that only hold the
 * instance list.
 */
export function deriveAssetSplitFaceFromInstance(
  instance: AssetInstanceStatusLike | null | undefined,
  options: AssetInstanceStatusOptions = {},
): AssetSplitFaceStatus {
  const now = options.now ?? Date.now()
  const runtime = instance?.runtime || instance?.runtimeState || null
  const schedules = instance?.selfDowntime?.schedules
  const open = Array.isArray(schedules) ? schedules.find((row) => row && !row.returnedAt) : null
  const shutdownMs = open ? toMs(open.shutdownAt) : null
  const latestWakeMs = open ? toMs(open.latestWakeAt) : null
  const scheduledOff =
    !!open &&
    (shutdownMs == null || now >= shutdownMs) &&
    (latestWakeMs == null || now <= latestWakeMs)
  const active = (options.alerts || []).filter((a) => a && !a.resolvedAt)
  const errorAlerts = active.filter((a) => {
    const sev = String(a.severity || a.state || '').toLowerCase()
    return sev === 'critical' || sev === 'error'
  }).length
  return deriveAssetSplitFace({
    hostingMode: (instance?.hosting?.mode as 'edge' | 'registry_hosted' | 'virtual' | undefined) ?? null,
    registrationStatus: instance?.registrationStatus ?? null,
    status: instance?.status ?? null,
    edgeLastHeartbeatAt: runtime?.edgeLastHeartbeatAt ?? instance?.lastHeartbeat ?? null,
    registryLastHeartbeatAt: runtime?.twinLastHeartbeatAt ?? null,
    registryLinked: !!(instance?.primaryRegistryId || instance?.hosting?.registryId),
    activeAlerts: active.length,
    errorAlerts,
    scheduledOff,
    scheduledReason: scheduledOff ? open?.reason ?? null : null,
    scheduledUntil: scheduledOff ? open?.latestWakeAt ?? null : null,
    now,
  })
}
