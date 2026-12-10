/**
 * Unit auto-formatting for asset metrics.
 *
 * A metric value is scaled to the most readable SI prefix within its family, so
 * `857722 kWh` renders as `857.7 MWh`, `0.0005 A` as `0.5 mA`, etc. The family
 * is inferred from the unit string; unknown units are formatted as-is.
 */

export type UnitFamily = 'energy' | 'power' | 'voltage' | 'current' | 'frequency'

type Prefix = { symbol: string; factor: number }
type FamilySpec = { base: string; prefixes: Prefix[] }

const FAMILIES: Record<UnitFamily, FamilySpec> = {
  energy: {
    base: 'Wh',
    prefixes: [
      { symbol: 'Wh', factor: 1 },
      { symbol: 'kWh', factor: 1e3 },
      { symbol: 'MWh', factor: 1e6 },
      { symbol: 'GWh', factor: 1e9 },
      { symbol: 'TWh', factor: 1e12 },
    ],
  },
  power: {
    base: 'W',
    prefixes: [
      { symbol: 'W', factor: 1 },
      { symbol: 'kW', factor: 1e3 },
      { symbol: 'MW', factor: 1e6 },
      { symbol: 'GW', factor: 1e9 },
    ],
  },
  voltage: {
    base: 'V',
    prefixes: [
      { symbol: 'V', factor: 1 },
      { symbol: 'kV', factor: 1e3 },
      { symbol: 'MV', factor: 1e6 },
    ],
  },
  current: {
    base: 'A',
    prefixes: [
      { symbol: 'nA', factor: 1e-9 },
      { symbol: 'µA', factor: 1e-6 },
      { symbol: 'mA', factor: 1e-3 },
      { symbol: 'A', factor: 1 },
      { symbol: 'kA', factor: 1e3 },
    ],
  },
  frequency: {
    base: 'Hz',
    prefixes: [
      { symbol: 'Hz', factor: 1 },
      { symbol: 'kHz', factor: 1e3 },
      { symbol: 'MHz', factor: 1e6 },
      { symbol: 'GHz', factor: 1e9 },
    ],
  },
}

const UNIT_LOOKUP: Record<string, { family: UnitFamily; factor: number }> = {}
for (const [family, spec] of Object.entries(FAMILIES)) {
  for (const prefix of spec.prefixes) {
    UNIT_LOOKUP[prefix.symbol] = { family: family as UnitFamily, factor: prefix.factor }
  }
}

const NUMBER_FORMAT = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 })

function formatNumber(value: number, digits?: number): string {
  if (digits != null) return value.toFixed(digits)
  return NUMBER_FORMAT.format(value)
}

/**
 * Format a metric value with a dynamic SI prefix.
 *
 * @param value  numeric value (null/NaN → `—`)
 * @param unit   unit string (e.g. `kWh`, `W`, `V`, `A`, `Hz`); unknown units are
 *               appended verbatim
 * @param options.digits  force a fixed decimal count
 */
export type MetricDisplayState = 'loading' | 'ready' | 'empty' | 'error'
export type MetricDisplay = { text: string; state: MetricDisplayState }

/**
 * State-aware metric display for blueprint webviews.
 *
 * Blueprint UIs should render `metricDisplay(...).text` and style by `.state`
 * instead of hand-rolling placeholders:
 * - `loading` → `…` (fetch in flight)
 * - `error`   → `!` (fetch failed)
 * - `empty`   → `—` (no value published)
 * - `ready`   → the auto-formatted value
 */
export function metricDisplay(input: {
  value?: number | null
  unit?: string | null
  loading?: boolean
  error?: string | null
  digits?: number
  /** Keep the given unit instead of scaling to a larger SI prefix. */
  fixedUnit?: boolean
}): MetricDisplay {
  if (input.loading) return { text: '…', state: 'loading' }
  if (input.error) return { text: '!', state: 'error' }
  if (input.value == null || !Number.isFinite(input.value)) return { text: '—', state: 'empty' }
  return {
    text: formatMetric(input.value, input.unit, { digits: input.digits, fixedUnit: input.fixedUnit }),
    state: 'ready',
  }
}

export function formatMetric(
  value: number | null | undefined,
  unit?: string | null,
  options: { digits?: number; fixedUnit?: boolean } = {},
): string {
  if (value == null || !Number.isFinite(value)) return '—'
  const found = unit ? UNIT_LOOKUP[unit] : undefined
  if (!found) return `${formatNumber(value, options.digits)}${unit ? ` ${unit}` : ''}`
  // Keep the caller's unit (e.g. always `kWh` for an energy dashboard) instead
  // of scaling to a larger prefix.
  if (options.fixedUnit) return `${formatNumber(value, options.digits)} ${unit}`
  const spec = FAMILIES[found.family]
  const baseValue = value * found.factor
  const abs = Math.abs(baseValue)
  // Largest prefix whose scaled value is >= 1 (i.e. the value lands in [1, 1000)).
  // Default to the base unit (factor 1) so zero/small values never get a
  // spurious nano/micro prefix (e.g. `0 nA`).
  let chosen = spec.prefixes.find((p) => p.factor === 1) || spec.prefixes[0]
  for (const prefix of spec.prefixes) {
    if (abs >= prefix.factor) chosen = prefix
  }
  const scaled = baseValue / chosen.factor
  return `${formatNumber(scaled, options.digits)} ${chosen.symbol}`
}
