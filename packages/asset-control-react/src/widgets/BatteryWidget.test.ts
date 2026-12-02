import { describe, expect, it } from 'vitest'
import { nextChargeState, voltageSlopePerMin, type ChargeLatch } from './BatteryWidget.js'

const idle: ChargeLatch = { state: 'idle', deadSince: null }

describe('voltageSlopePerMin', () => {
  it('returns null with fewer than two samples', () => {
    expect(voltageSlopePerMin([])).toBeNull()
    expect(voltageSlopePerMin([{ t: 0, v: 7 }])).toBeNull()
  })

  it('computes a rising slope in volts per minute', () => {
    // +0.05 V over 60 s = 0.05 V/min.
    const slope = voltageSlopePerMin([
      { t: 0, v: 7.0 },
      { t: 30_000, v: 7.025 },
      { t: 60_000, v: 7.05 },
    ])
    expect(slope).toBeCloseTo(0.05, 6)
  })

  it('computes a falling slope', () => {
    const slope = voltageSlopePerMin([
      { t: 0, v: 7.05 },
      { t: 60_000, v: 7.0 },
    ])
    expect(slope).toBeCloseTo(-0.05, 6)
  })

  it('returns null when every sample shares one timestamp', () => {
    expect(
      voltageSlopePerMin([
        { t: 1000, v: 7.0 },
        { t: 1000, v: 7.1 },
      ]),
    ).toBeNull()
  })
})

describe('nextChargeState', () => {
  it('latches charging on a clear rise', () => {
    expect(nextChargeState(idle, 0.05, 0).state).toBe('charging')
  })

  it('latches discharging on a clear fall', () => {
    expect(nextChargeState(idle, -0.05, 0).state).toBe('discharging')
  })

  it('holds charging through a dead-band dip until the hold window elapses', () => {
    const charging: ChargeLatch = { state: 'charging', deadSince: null }
    // First dead-band tick starts the countdown but keeps charging.
    const a = nextChargeState(charging, 0.0, 1_000)
    expect(a.state).toBe('charging')
    expect(a.deadSince).toBe(1_000)
    // Still inside the hold window.
    const b = nextChargeState(a, 0.01, 30_000)
    expect(b.state).toBe('charging')
    expect(b.deadSince).toBe(1_000)
    // Past the hold window → idle.
    const c = nextChargeState(b, 0.01, 61_000)
    expect(c.state).toBe('idle')
    expect(c.deadSince).toBeNull()
  })

  it('cancels the release countdown when the slope rises again', () => {
    const charging: ChargeLatch = { state: 'charging', deadSince: null }
    const a = nextChargeState(charging, 0.0, 1_000)
    expect(a.deadSince).toBe(1_000)
    const b = nextChargeState(a, 0.05, 2_000)
    expect(b.state).toBe('charging')
    expect(b.deadSince).toBeNull()
  })

  it('switches straight to discharging on a clear reversal', () => {
    const charging: ChargeLatch = { state: 'charging', deadSince: 1_000 }
    expect(nextChargeState(charging, -0.05, 2_000).state).toBe('discharging')
  })

  it('keeps the previous state when the slope is unknown', () => {
    const charging: ChargeLatch = { state: 'charging', deadSince: 1_000 }
    expect(nextChargeState(charging, null, 2_000)).toBe(charging)
  })

  it('stays idle in the dead-band', () => {
    expect(nextChargeState(idle, 0.0, 1_000).state).toBe('idle')
  })
})
