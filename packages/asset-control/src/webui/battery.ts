/**
 * Battery-bank summary for asset webviews.
 *
 * The series/parallel topology math (sum current for parallel packs, sum
 * voltage for series strings, capacity from the online packs) is a **virtual
 * metric computed on the edge** from the blueprint's topology + component
 * metrics. The web UI only reads those bank metrics — it never does the
 * topology math itself.
 *
 * Blueprints supply their own metric-id lists; this helper is asset-agnostic.
 */

import { firstValue, type MetricSnapshot } from './metrics.js'

/** Metric ids for the edge-computed battery-bank virtual metrics. */
export type BatteryBankMetricIds = {
  soc?: string[]
  voltage?: string[]
  current?: string[]
  power?: string[]
  capacityWh?: string[]
  capacityAh?: string[]
}

export type BatteryBankSummary = {
  soc: number | null
  voltage: number | null
  current: number | null
  power: number | null
  capacity: number | null
  capacityAh: number | null
  source: 'bank' | 'none'
}

/**
 * Read the battery-bank values the edge publishes. `power` falls back to
 * `voltage × current` (P = V·I, not topology math) when the edge does not
 * publish a bank power metric.
 */
export function batteryBankSummary(
  snapshot: MetricSnapshot,
  ids: BatteryBankMetricIds,
): BatteryBankSummary {
  const soc = ids.soc ? firstValue(snapshot, ids.soc) : null
  const voltage = ids.voltage ? firstValue(snapshot, ids.voltage) : null
  const current = ids.current ? firstValue(snapshot, ids.current) : null
  const capacity = ids.capacityWh ? firstValue(snapshot, ids.capacityWh) : null
  const capacityAh = ids.capacityAh ? firstValue(snapshot, ids.capacityAh) : null
  const power = ids.power
    ? firstValue(snapshot, ids.power)
    : voltage != null && current != null
      ? voltage * current
      : null
  return {
    soc,
    voltage,
    current,
    power,
    capacity,
    capacityAh,
    source: soc != null || voltage != null ? 'bank' : 'none',
  }
}
