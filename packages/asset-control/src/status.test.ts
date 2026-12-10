import { describe, expect, it } from 'vitest'
import {
  deriveAssetSplitFace,
  deriveAssetStatusFromSummary,
  formatAssetAge,
  type AssetStatusSignals,
} from './status.js'

const NOW = Date.parse('2026-12-02T12:00:00.000Z')
const ago = (ms: number) => NOW - ms

function signals(overrides: Partial<AssetStatusSignals> = {}): AssetStatusSignals {
  return {
    hostingMode: 'edge',
    registrationStatus: 'registered',
    status: 'online',
    edgeLastHeartbeatAt: ago(9_000),
    registryLastHeartbeatAt: ago(20_000),
    registryLinked: true,
    now: NOW,
    ...overrides,
  }
}

describe('formatAssetAge', () => {
  it('formats seconds, minutes, hours, days and never', () => {
    expect(formatAssetAge(9_000)).toBe('9s ago')
    expect(formatAssetAge(3 * 60_000)).toBe('3m ago')
    expect(formatAssetAge(2 * 60 * 60_000)).toBe('2h ago')
    expect(formatAssetAge(4 * 24 * 60 * 60_000)).toBe('4d ago')
    expect(formatAssetAge(null)).toBe('never')
  })
})

describe('deriveAssetSplitFace', () => {
  it('shows a live edge and an online registry', () => {
    const status = deriveAssetSplitFace(signals())
    expect(status.edge.tone).toBe('ok')
    expect(status.edge.label).toBe('Edge live · 9s ago')
    expect(status.registry.tone).toBe('ok')
    expect(status.registry.label).toBe('Registry online')
    expect(status.tone).toBe('ok')
    expect(status.offReason).toBeNull()
  })

  it('turns the edge yellow when the heartbeat is stale', () => {
    const status = deriveAssetSplitFace(signals({ edgeLastHeartbeatAt: ago(10 * 60_000) }))
    expect(status.edge.tone).toBe('warn')
    expect(status.edge.label).toBe('Off · unscheduled · 10m ago')
    expect(status.offReason).toBe('unscheduled')
  })

  it('marks a scheduled downtime yellow, not red', () => {
    const status = deriveAssetSplitFace(
      signals({
        edgeLastHeartbeatAt: ago(20 * 60_000),
        scheduledOff: true,
        scheduledReason: 'maintenance',
        scheduledUntil: new Date(NOW + 60 * 60_000).toISOString(),
      }),
    )
    expect(status.edge.tone).toBe('warn')
    expect(status.edge.label).toBe('Off · scheduled')
    expect(status.edge.detail).toContain('maintenance')
    expect(status.offReason).toBe('scheduled')
    expect(status.tone).toBe('warn')
  })

  it('marks active error alerts red even when the edge is live', () => {
    const status = deriveAssetSplitFace(signals({ errorAlerts: 2, activeAlerts: 3 }))
    expect(status.edge.tone).toBe('error')
    expect(status.edge.label).toContain('Edge live')
    expect(status.edge.label).toContain('2 alerts')
    expect(status.edge.alertCount).toBe(2)
    expect(status.edge.labelPrefix).toContain('Edge live')
    expect(status.edge.alertLabel).toBe('2 alerts')
    expect(status.tone).toBe('error')
    // The edge is still live; alerts are not an "off" reason.
    expect(status.offReason).toBeNull()
  })

  it('explains an unscheduled outage with active error alerts', () => {
    const status = deriveAssetSplitFace(
      signals({ edgeLastHeartbeatAt: ago(20 * 60_000), errorAlerts: 1, activeAlerts: 1 }),
    )
    expect(status.edge.tone).toBe('error')
    expect(status.edge.label).toBe('Off · 1 error alert')
    expect(status.edge.alertCount).toBe(1)
    expect(status.edge.alertLabel).toBe('1 error alert')
    expect(status.offReason).toBe('error_alerts')
  })

  it('explains a registry-offline outage', () => {
    const status = deriveAssetSplitFace(
      signals({
        edgeLastHeartbeatAt: ago(20 * 60_000),
        registryLastHeartbeatAt: ago(30 * 60_000),
      }),
    )
    expect(status.registry.tone).toBe('error')
    expect(status.edge.label).toBe('Off · registry offline')
    expect(status.offReason).toBe('registry_offline')
  })

  it('explains a not-registered asset', () => {
    const status = deriveAssetSplitFace(
      signals({
        registrationStatus: 'unregistered',
        status: 'pre-registered',
        edgeLastHeartbeatAt: null,
      }),
    )
    expect(status.edge.label).toBe('Off · not registered')
    expect(status.edge.tone).toBe('unknown')
    expect(status.offReason).toBe('not_registered')
  })

  it('explains an asset that never connected', () => {
    const status = deriveAssetSplitFace(
      signals({ registrationStatus: 'registered', status: 'registered', edgeLastHeartbeatAt: null }),
    )
    expect(status.edge.label).toBe('Off · never connected')
    expect(status.edge.tone).toBe('unknown')
    expect(status.offReason).toBe('never_connected')
  })

  it('keeps the registry face unknown when no registry is linked', () => {
    const status = deriveAssetSplitFace(signals({ registryLinked: false, registryLastHeartbeatAt: null }))
    expect(status.registry.tone).toBe('unknown')
    expect(status.registry.label).toBe('No registry')
  })

  it('shows a virtual asset as registry-only instead of never connected', () => {
    const status = deriveAssetSplitFace(
      signals({
        hostingMode: 'virtual',
        edgeLastHeartbeatAt: null,
        registryLastHeartbeatAt: ago(20_000),
      }),
    )
    expect(status.edge.label).toBe('No edge (virtual)')
    expect(status.edge.tone).toBe('unknown')
    expect(status.registry.tone).toBe('ok')
    expect(status.tone).toBe('ok')
    expect(status.offReason).toBeNull()
  })

  it('warns when the edge is live but the registry is offline', () => {
    const status = deriveAssetSplitFace(signals({ registryLastHeartbeatAt: ago(30 * 60_000) }))
    expect(status.edge.tone).toBe('ok')
    expect(status.registry.tone).toBe('error')
    expect(status.tone).toBe('warn')
  })
})

describe('deriveAssetStatusFromSummary', () => {
  it('maps the batch command payload', () => {
    const status = deriveAssetStatusFromSummary(
      {
        assetInstanceId: 'a1',
        hostingMode: 'edge',
        registrationStatus: 'registered',
        status: 'online',
        registry: { linked: true, health: 'online', lastHeartbeatAt: new Date(ago(20_000)).toISOString() },
        edge: { lastHeartbeatAt: new Date(ago(9_000)).toISOString(), ageMs: 9_000, online: true },
      },
      NOW,
    )
    expect(status.edge.label).toBe('Edge live · 9s ago')
    expect(status.registry.label).toBe('Registry online')
  })
})
