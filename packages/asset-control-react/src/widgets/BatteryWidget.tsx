import React, { useRef } from 'react'

// `power` only counts when it is a battery/energy power metric — a bare
// `robot.power.servo_enabled` GPIO switch must not render as battery power.
const BATTERY_RE = /battery|soc|charge|current|ampere|amp\b|voltage|volt|(?:energy|battery)[._][a-z0-9._]*power/i
/** Metrics whose value is coloured relative to the client-observed min/max. */
const RANGE_RE = /power|current|ampere|amp\b|voltage|volt/i
const SOC_RE = /soc|charge|battery.*pct/i
const VOLTAGE_RE = /voltage|volt/i
const CHARGE_FLAG_RE = /(^|[._])(charging|is_charging|charge_state|charge_flag)([._]|$)/i

type ChargeState = 'charging' | 'discharging' | 'idle'

/** Slope (V/min) at/above which a rise counts as charging. */
const CHARGE_RISE_PER_MIN = 0.02
/** Slope (V/min) at/below which a fall counts as discharging. */
const CHARGE_FALL_PER_MIN = -0.02
/** How long the slope may sit in the dead-band before the badge releases. */
const CHARGE_HOLD_MS = 60_000
/** Keep the voltage window bounded even at high metrics tick rates. */
const CHARGE_HISTORY_MAX = 300

function unitOf(key: string): string {
  const base = key.split('{')[0].split('@')[0].toLowerCase()
  if (/(_pct|percent|percentage)$/.test(base)) return '%'
  if (/(_a|_amp|_ampere|ampere|amps)$/.test(base)) return ' A'
  if (/(_v|_volt|voltage|volts)$/.test(base)) return ' V'
  if (/(_w|_watt|power_w|watts)$/.test(base)) return ' W'
  if (/(_c|_celsius|temp_c)$/.test(base)) return ' °C'
  if (/(_wh|_kwh)$/.test(base)) return ' Wh'
  return ''
}

function shortLabel(key: string): string {
  const base = key.split('{')[0].split('@')[0]
  const parts = base.split('.')
  return parts[parts.length - 1].replace(/_/g, ' ')
}

function formatValue(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) >= 100) return value.toFixed(0)
  if (Math.abs(value) >= 10) return value.toFixed(1)
  return value.toFixed(2)
}

/** Green (low) → amber (mid) → red (high); lightness comes from the theme. */
function heatColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t))
  const hue = (1 - clamped) * 120
  return `hsl(${hue.toFixed(0)}, 80%, var(--nac-heat-lightness, 66%))`
}

/**
 * Least-squares slope of the voltage window in volts per minute. Using the
 * whole window (not just first vs last) keeps a single noisy sample from
 * flipping the sign of the estimate.
 */
export function voltageSlopePerMin(history: Array<{ t: number; v: number }>): number | null {
  if (history.length < 2) return null
  const t0 = history[0].t
  const n = history.length
  let sx = 0
  let sy = 0
  let sxx = 0
  let sxy = 0
  for (const p of history) {
    const x = (p.t - t0) / 60_000
    sx += x
    sy += p.v
    sxx += x * x
    sxy += x * p.v
  }
  const denom = n * sxx - sx * sx
  if (Math.abs(denom) < 1e-12) return null
  const slope = (n * sxy - sx * sy) / denom
  return Number.isFinite(slope) ? slope : null
}

export type ChargeLatch = { state: ChargeState; deadSince: number | null }

/**
 * Charging estimate from the voltage trend (the RaspTank HAT has no current
 * sensor). Mirrors the edge's `port.qi-rx.charging` derived metric, but with a
 * hysteresis latch: a clear rise/fall switches immediately, while a slope in
 * the dead-band holds the previous state for `holdMs` before releasing. This
 * stops noisy pack voltage from flickering the badge on every metrics tick.
 */
export function nextChargeState(
  prev: ChargeLatch,
  slope: number | null,
  now: number,
  holdMs = CHARGE_HOLD_MS,
): ChargeLatch {
  if (slope == null) return prev
  if (slope >= CHARGE_RISE_PER_MIN) return { state: 'charging', deadSince: null }
  if (slope <= CHARGE_FALL_PER_MIN) return { state: 'discharging', deadSince: null }
  // Dead-band: hold a non-idle state until the slope has stayed here long
  // enough, then fall back to idle.
  if (prev.state === 'idle') return prev
  const since = prev.deadSince ?? now
  if (now - since >= holdMs) return { state: 'idle', deadSince: null }
  return { state: prev.state, deadSince: since }
}

/**
 * Small semi-transparent battery / current / power widgets over the camera.
 * Power, current and voltage are coloured relative to the min/max the client
 * has observed this session; the SOC card shows a charging state derived from
 * the voltage trend (or a `charging` metric when the asset exposes one).
 */
export function BatteryWidget({ latest }: { latest: Record<string, number> }): React.ReactElement | null {
  const ranges = useRef<Record<string, { min: number; max: number }>>({})
  const voltageHistory = useRef<Array<{ t: number; v: number }>>([])
  const chargeLatch = useRef<ChargeLatch>({ state: 'idle', deadSince: null })
  const entries = Object.entries(latest)
    .filter(([key]) => BATTERY_RE.test(key))
    .slice(0, 4)
  if (!entries.length) return null

  for (const [key, value] of entries) {
    if (!RANGE_RE.test(key) || !Number.isFinite(value)) continue
    const range = ranges.current[key] || { min: value, max: value }
    range.min = Math.min(range.min, value)
    range.max = Math.max(range.max, value)
    ranges.current[key] = range
  }

  // Track the voltage trend for the charging estimate. Sample every tick (not
  // only on change) so the least-squares slope always has a time reference.
  const voltageEntry = entries.find(([key]) => VOLTAGE_RE.test(key))
  if (voltageEntry && Number.isFinite(voltageEntry[1])) {
    const now = Date.now()
    const history = voltageHistory.current
    history.push({ t: now, v: voltageEntry[1] })
    while (history.length && now - history[0].t > 60_000) history.shift()
    if (history.length > CHARGE_HISTORY_MAX) history.splice(0, history.length - CHARGE_HISTORY_MAX)
  }

  const flagKey = Object.keys(latest).find((key) => CHARGE_FLAG_RE.test(key))
  const flagValue = flagKey != null ? latest[flagKey] : undefined
  let chargeState: ChargeState
  if (flagValue != null) {
    chargeState = flagValue > 0 ? 'charging' : 'idle'
  } else {
    chargeLatch.current = nextChargeState(
      chargeLatch.current,
      voltageSlopePerMin(voltageHistory.current),
      Date.now(),
    )
    chargeState = chargeLatch.current.state
  }

  return (
    <div className="nac-battery">
      {entries.map(([key, value]) => {
        const ranged = RANGE_RE.test(key)
        const range = ranges.current[key]
        const t = range && range.max > range.min ? (value - range.min) / (range.max - range.min) : 0.5
        const color = ranged ? heatColor(t) : undefined
        const isSoc = SOC_RE.test(key)
        return (
          <div key={key} className="nac-battery-card" title={key}>
            <span className="nac-battery-label">{shortLabel(key)}</span>
            <strong className="nac-battery-value" style={color ? { color } : undefined}>
              {formatValue(value)}
              {unitOf(key)}
            </strong>
            {ranged ? (
              <span className="nac-battery-bar">
                <span style={{ width: `${Math.round(t * 100)}%`, background: color }} />
              </span>
            ) : null}
            {isSoc ? (
              <span className={`nac-battery-state is-${chargeState}`}>
                {chargeState === 'charging' ? '⚡ Charging' : chargeState === 'discharging' ? 'Discharging' : 'Idle'}
              </span>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
