/**
 * Generic metric-snapshot helpers for asset webviews.
 *
 * The edge / registry returns a flat `{ "metric.id{label=value}": number }`
 * snapshot (see `anx.asset.metrics.realtime`). These helpers parse that shape
 * and answer the questions every asset UI asks — "give me the series for this
 * metric", "sum the meters whose id matches these prefixes", "read phase l2 of
 * meter X" — without any asset-specific knowledge. Blueprints keep their own
 * metric-id lists and pass them in.
 *
 * Everything here is pure and DOM-free so it can be unit-tested and reused by
 * portal, app, desktop and the edge kiosk bundle alike.
 */

export type MetricLabels = Record<string, string>

/** One parsed metric series row. */
export type MetricRow = {
  /** The original snapshot key, e.g. `energy.meter.power_w{meter_id="comp-orno-1"}`. */
  key: string
  /** The metric id without labels. */
  id: string
  labels: MetricLabels
  value: number
}

/** A flat metric snapshot: key → numeric value. */
export type MetricSnapshot = Record<string, number>

/** Query results keyed by a caller-chosen name (e.g. `pvPower`). */
export type MetricQueries = Record<string, number | null>

const METRIC_RE = /^([a-zA-Z0-9_.]+)(?:\{(.*)\})?$/

/** Split `id{label=value,...}` into its id and labels. */
export function parseMetricKey(key: string | null | undefined): { id: string; labels: MetricLabels } {
  const match = METRIC_RE.exec(String(key || '').trim())
  if (!match) return { id: String(key || ''), labels: {} }
  const labels: MetricLabels = {}
  if (match[2]) {
    for (const part of match[2].split(',')) {
      const eq = part.indexOf('=')
      if (eq < 0) continue
      const name = part.slice(0, eq).trim()
      let value = part.slice(eq + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      labels[name] = value
    }
  }
  return { id: match[1], labels }
}

/** Coerce a raw metric value (number, `{ value }`, or numeric string) to a number. */
export function numericValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (value && typeof value === 'object' && typeof (value as { value?: unknown }).value === 'number') {
    return (value as { value: number }).value
  }
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return null
}

/**
 * Normalize a command result into a flat snapshot. Accepts the region/edge
 * envelope (`responseObject.latest.metrics` / `.values`) or a bare snapshot.
 */
export function normalizeLatest(result: unknown): MetricSnapshot {
  const body = (result && typeof result === 'object' ? (result as Record<string, unknown>).responseObject : null) as
    | Record<string, unknown>
    | null
  const root = body && typeof body === 'object' ? body : {}
  const latest =
    root.latest && typeof root.latest === 'object'
      ? (root.latest as Record<string, unknown>)
      : root
  const metrics =
    latest.metrics && typeof latest.metrics === 'object'
      ? (latest.metrics as Record<string, unknown>)
      : latest.values && typeof latest.values === 'object'
        ? (latest.values as Record<string, unknown>)
        : {}
  const out: MetricSnapshot = {}
  for (const [key, raw] of Object.entries(metrics)) {
    const value = numericValue(raw)
    if (value != null) out[key] = value
  }
  return out
}

/** Every series row whose metric id equals `id`. */
export function seriesFor(snapshot: MetricSnapshot, id: string): MetricRow[] {
  const rows: MetricRow[] = []
  for (const [key, value] of Object.entries(snapshot)) {
    const parsed = parseMetricKey(key)
    if (parsed.id === id) rows.push({ key, id, labels: parsed.labels, value })
  }
  return rows
}

/** Match a metric id plus every requested label (setpoint targets). */
export function seriesForTarget(
  snapshot: MetricSnapshot,
  id: string,
  labels: MetricLabels | null | undefined,
): MetricRow[] {
  const want = labels && typeof labels === 'object' ? labels : {}
  return seriesFor(snapshot, id).filter((row) =>
    Object.entries(want).every(([name, value]) => String(row.labels[name]) === String(value)),
  )
}

/** The most specific identity label on a row, falling back to `fallback`. */
export function labelOf(row: MetricRow, fallback: string): string {
  return (
    row.labels.device_id ||
    row.labels.array_id ||
    row.labels.inverter_id ||
    row.labels.pack_id ||
    row.labels.meter_id ||
    fallback
  )
}

/** First non-empty series among a list of candidate metric ids. */
export function firstSeries(snapshot: MetricSnapshot, ids: string | string[]): MetricRow[] {
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    const rows = seriesFor(snapshot, id)
    if (rows.length) return rows
  }
  return []
}

/** First value among a list of candidate metric ids. */
export function firstValue(snapshot: MetricSnapshot, ids: string | string[]): number | null {
  const rows = firstSeries(snapshot, ids)
  return rows.length ? rows[0].value : null
}

/** Sum the first non-empty series among a list of candidate metric ids. */
export function sumFirst(snapshot: MetricSnapshot, ids: string | string[]): number | null {
  const rows = firstSeries(snapshot, ids)
  if (!rows.length) return null
  return rows.reduce((acc, row) => acc + row.value, 0)
}

/** Prefer an explicit query result, then the realtime series sum. */
export function queryOrSeries(
  queries: MetricQueries,
  key: string,
  snapshot: MetricSnapshot,
  ids: string | string[],
): number | null {
  const q = queries[key]
  if (typeof q === 'number' && Number.isFinite(q)) return q
  return sumFirst(snapshot, ids)
}

/**
 * Sum only the series whose meter/device label matches one of `prefixes`
 * (e.g. the three ORNO grid meters, excluding the internal IoT meter).
 */
export function sumMeters(
  snapshot: MetricSnapshot,
  ids: string | string[],
  prefixes: string[],
): number | null {
  let total: number | null = null
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    for (const row of seriesFor(snapshot, id)) {
      const label = String(row.labels.meter_id || row.labels.device_id || '').toLowerCase()
      if (prefixes.some((p) => label.includes(p))) {
        total = (total || 0) + row.value
      }
    }
  }
  return total
}

/** Match a series by a 1-based index embedded in any label (e.g. `pv-1`). */
export function seriesForIndex(
  snapshot: MetricSnapshot,
  ids: string | string[],
  index: number,
): MetricRow | undefined {
  const want = String(index)
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    const row = seriesFor(snapshot, id).find((r) =>
      Object.values(r.labels).some((v) => String(v) === want || String(v).endsWith(want)),
    )
    if (row) return row
  }
  return undefined
}

/** Value of the series matched by `seriesForIndex`. */
export function valueForIndex(
  snapshot: MetricSnapshot,
  ids: string | string[],
  index: number,
): number | null {
  const row = seriesForIndex(snapshot, ids, index)
  return row ? row.value : null
}

/** Match a metric series by its exact `meter_id`/`device_id` label. */
export function seriesForMeter(
  snapshot: MetricSnapshot,
  ids: string | string[],
  meterId: string,
): MetricRow | undefined {
  const want = String(meterId).toLowerCase()
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    const row = seriesFor(snapshot, id).find((r) => {
      const label = String(r.labels.meter_id || r.labels.device_id || '').toLowerCase()
      return label === want || label.includes(want)
    })
    if (row) return row
  }
  return undefined
}

/** Value of the series matched by `seriesForMeter`. */
export function valueForMeter(
  snapshot: MetricSnapshot,
  ids: string | string[],
  meterId: string,
): number | null {
  const row = seriesForMeter(snapshot, ids, meterId)
  return row ? row.value : null
}

/** Match a metric series by `meter_id`/`device_id` AND a `phase` label (l1/l2/l3). */
export function valueForMeterPhase(
  snapshot: MetricSnapshot,
  ids: string | string[],
  meterId: string,
  phase: string,
): number | null {
  const want = String(meterId).toLowerCase()
  const wantPhase = String(phase).toLowerCase()
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    const row = seriesFor(snapshot, id).find((r) => {
      const label = String(r.labels.meter_id || r.labels.device_id || '').toLowerCase()
      const ph = String(r.labels.phase || '').toLowerCase()
      return (label === want || label.includes(want)) && ph === wantPhase
    })
    if (row) return row.value
  }
  return null
}

/**
 * Value of a meter's total row (the one without a `phase` label), falling back
 * to the first matching row. Use this for cumulative import/export counters,
 * which are also published per phase.
 */
export function valueForMeterTotal(
  snapshot: MetricSnapshot,
  ids: string | string[],
  meterId: string,
): number | null {
  const want = String(meterId).toLowerCase()
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    const rows = seriesFor(snapshot, id).filter((r) => {
      const label = String(r.labels.meter_id || r.labels.device_id || '').toLowerCase()
      return label === want || label.includes(want)
    })
    if (!rows.length) continue
    const total = rows.find((r) => !r.labels.phase)
    return (total || rows[0]).value
  }
  return null
}

/** Infer a unit from a metric id suffix (for contract/shadow metric rows). */
export function unitForMetric(metricId: string | null | undefined): string {
  const id = String(metricId || '')
  if (id.endsWith('_kwh')) return 'kWh'
  if (id.endsWith('_wh')) return 'Wh'
  if (id.endsWith('_w')) return 'W'
  if (id.endsWith('_v')) return 'V'
  if (id.endsWith('_a')) return 'A'
  if (id.endsWith('_hz')) return 'Hz'
  if (id.endsWith('_pct')) return '%'
  if (id.endsWith('_c')) return '°C'
  return ''
}
