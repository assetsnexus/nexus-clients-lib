import { describe, expect, it } from 'vitest'
import { deriveAssetBadge, type AssetBadgeInput } from './badge.js'

const NOW = 1_000_000

function input(overrides: Partial<AssetBadgeInput> = {}): AssetBadgeInput {
  return {
    hostingMode: 'edge',
    registrationStatus: 'registered',
    status: 'online',
    runtimeState: { activeSide: 'edge', edgeLastHeartbeatAt: NOW - 1000, twinLastHeartbeatAt: null },
    blueprintPlansEdge: true,
    now: NOW,
    ...overrides,
  }
}

describe('deriveAssetBadge', () => {
  it('green when the twin is online and fresh', () => {
    expect(
      deriveAssetBadge(
        input({
          runtimeState: { activeSide: 'twin', edgeLastHeartbeatAt: null, twinLastHeartbeatAt: NOW - 1000 },
        }),
      ),
    ).toBe('green')
  })

  it('green when virtual and the registry is online', () => {
    expect(
      deriveAssetBadge(
        input({
          hostingMode: 'virtual',
          blueprintPlansEdge: false,
          runtimeState: { activeSide: 'twin', edgeLastHeartbeatAt: null, twinLastHeartbeatAt: null },
        }),
      ),
    ).toBe('green')
  })

  it('blue when the registry is online but the twin is offline', () => {
    expect(
      deriveAssetBadge(
        input({
          runtimeState: { activeSide: 'edge', edgeLastHeartbeatAt: NOW - 1000, twinLastHeartbeatAt: null },
        }),
      ),
    ).toBe('blue')
  })

  it('blue when the twin heartbeat is stale', () => {
    expect(
      deriveAssetBadge(
        input({
          runtimeState: { activeSide: 'twin', edgeLastHeartbeatAt: null, twinLastHeartbeatAt: NOW - 120_000 },
        }),
      ),
    ).toBe('blue')
  })

  it('gray when the registry is offline', () => {
    expect(
      deriveAssetBadge(
        input({
          registrationStatus: 'unregistered',
          status: 'offline',
          runtimeState: null,
        }),
      ),
    ).toBe('gray')
  })
})
