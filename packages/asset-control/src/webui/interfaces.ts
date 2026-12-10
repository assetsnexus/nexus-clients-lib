/**
 * Generic asset interface health + network switching helpers.
 *
 * The edge exposes bus/network health through `anx.asset.diagnosis.*` commands
 * and the network contract through `anx.asset.network.*` (os-bridge). These
 * helpers normalize those responses so any asset blueprint (powerstation,
 * rasptank, …) can render the same interface panel.
 *
 * Pure and DOM-free: the webview calls the commands and passes the responses in.
 */

export const INTERFACE_COMMANDS = {
  peripherals: 'anx.asset.diagnosis.peripherals',
  connectors: 'anx.asset.diagnosis.connectors',
  interfaces: 'anx.asset.diagnosis.interfaces',
  connectivity: 'anx.asset.diagnosis.connectivity',
  wifiList: 'anx.asset.network.wifi.list',
  wifiActivate: 'anx.asset.network.wifi.activate',
} as const

export type PeripheralKind = {
  kind: string
  driver?: string
  available: boolean
  enabled: boolean
  channels: string[]
}

export type ConnectorDevice = {
  id: string
  status: string
  failures: number
  lastSuccess: string | null
}

export type ConnectorPort = {
  path: string
  open: boolean
  devices: ConnectorDevice[]
}

export type NetworkRoute = {
  iface: string
  kind: string
  online: boolean
  rttMs: number | null
}

export type NetworkCandidate = {
  ssid: string
  source: string
  priority: number
  accessId?: string
  profileId?: string
  contractId?: string
  ok?: boolean
}

export type InterfaceHealth = {
  peripherals: PeripheralKind[]
  modbusPorts: ConnectorPort[]
  routes: NetworkRoute[]
  activeRoute: string | null
  state: string | null
  wifiAvailable: boolean | null
  ethernetAvailable: boolean | null
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}
function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}
function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}
function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Normalize the four diagnosis responses into one interface-health view. */
export function interfaceHealth(input: {
  peripherals?: unknown
  connectors?: unknown
  interfaces?: unknown
  connectivity?: unknown
}): InterfaceHealth {
  const peripherals = arr(obj(input.peripherals).kinds).map((raw) => {
    const row = obj(raw)
    return {
      kind: str(row.kind),
      driver: str(row.driver) || undefined,
      available: row.available === true,
      enabled: row.enabled === true,
      channels: arr(row.channels).map((channel) => String(channel)),
    }
  })
  const modbusPorts = arr(obj(obj(input.connectors).modbus).ports).map((raw) => {
    const port = obj(raw)
    return {
      path: str(port.path),
      open: port.open === true,
      devices: arr(port.devices).map((device) => {
        const dev = obj(device)
        return {
          id: str(dev.id),
          status: str(dev.status),
          failures: num(dev.failures) ?? 0,
          lastSuccess: typeof dev.lastSuccess === 'string' ? dev.lastSuccess : null,
        }
      }),
    }
  })
  const connectivity = obj(input.connectivity)
  const snapshot = obj(connectivity.snapshot)
  const routes = arr(snapshot.routes).map((raw) => {
    const route = obj(raw)
    return {
      iface: str(route.iface),
      kind: str(route.kind),
      online: route.online === true,
      rttMs: num(route.rttMs),
    }
  })
  const interfaces = obj(obj(input.interfaces).interfaces)
  const wifi = obj(interfaces.wifi)
  const ethernet = obj(interfaces.ethernet)
  return {
    peripherals,
    modbusPorts,
    routes,
    activeRoute: str(snapshot.activeRoute) || null,
    state: str(snapshot.state) || null,
    wifiAvailable: typeof wifi.available === 'boolean' ? wifi.available : null,
    ethernetAvailable: typeof ethernet.available === 'boolean' ? ethernet.available : null,
  }
}

/**
 * Network candidates for the switch dropdown. Prefers the network contract
 * (`wifi.list` owned profiles, which carry an `accessId`/`profileId` the
 * os-bridge can activate), then falls back to the connectivity candidates.
 */
export function networkCandidates(input: {
  wifiList?: unknown
  connectivity?: unknown
}): NetworkCandidate[] {
  const out: NetworkCandidate[] = []
  const seen = new Set<string>()
  const push = (candidate: NetworkCandidate) => {
    if (!candidate.ssid || seen.has(candidate.ssid)) return
    seen.add(candidate.ssid)
    out.push(candidate)
  }
  for (const raw of arr(obj(input.wifiList).owned)) {
    const row = obj(raw)
    push({
      ssid: str(row.ssid) || str(row.accessId) || str(row.profileId),
      source: 'contract',
      priority: num(row.priority) ?? 0,
      accessId: str(row.accessId) || undefined,
      profileId: str(row.profileId) || undefined,
      contractId: str(row.contractId) || undefined,
      ok: typeof row.ok === 'boolean' ? row.ok : undefined,
    })
  }
  for (const raw of arr(obj(input.connectivity).candidates)) {
    const row = obj(raw)
    push({
      ssid: str(row.ssid),
      source: str(row.source) || 'os_known',
      priority: num(row.priority) ?? 0,
      accessId: str(row.accessId) || undefined,
      profileId: str(row.profileId) || undefined,
    })
  }
  return out
}

/** Payload for `anx.asset.network.wifi.activate` for one candidate. */
export function activateNetworkPayload(candidate: NetworkCandidate): Record<string, unknown> {
  if (candidate.accessId) return { accessId: candidate.accessId }
  if (candidate.profileId) return { profileId: candidate.profileId }
  return {}
}
