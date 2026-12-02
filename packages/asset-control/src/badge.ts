/** Asset status badge: green = twin online (or virtual + registry online), blue = registry online / twin offline, gray = otherwise. */

export type AssetBadge = 'green' | 'blue' | 'gray'

export type AssetBadgeInput = {
  hostingMode: 'edge' | 'registry_hosted' | 'virtual' | null
  registrationStatus: 'unregistered' | 'pending' | 'registered' | null
  status: 'pre-registered' | 'registered' | 'online' | 'offline' | 'error' | null
  runtimeState: {
    activeSide: 'edge' | 'twin' | null
    edgeLastHeartbeatAt: number | null
    twinLastHeartbeatAt: number | null
  } | null
  /** True when the blueprint plans an edge (i.e. not a virtual-only asset). */
  blueprintPlansEdge: boolean
  now: number
  /** Heartbeat freshness window (default 90s). */
  freshMs?: number
}

function fresh(at: number | null, now: number, windowMs: number): boolean {
  return typeof at === 'number' && Number.isFinite(at) && now - at <= windowMs
}

export function deriveAssetBadge(input: AssetBadgeInput): AssetBadge {
  const windowMs = input.freshMs ?? 90_000
  const registered = input.registrationStatus === 'registered' || input.status === 'online'
  const virtual = input.hostingMode === 'virtual' || !input.blueprintPlansEdge
  const twinOnline =
    !!input.runtimeState &&
    input.runtimeState.activeSide === 'twin' &&
    fresh(input.runtimeState.twinLastHeartbeatAt, input.now, windowMs)

  if (twinOnline) return 'green'
  if (virtual && registered) return 'green'
  if (registered) return 'blue'
  return 'gray'
}
