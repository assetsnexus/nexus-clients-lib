/**
 * Generic energy statistics for asset webviews.
 *
 * The edge integrates power into kWh with edge-local day/week buckets
 * (`derivedMetrics` `integrate` + `buckets: true`), so a webview can read
 * `*_today_kwh`, `*_yesterday_kwh`, `*_week_kwh` (ISO week to date) and
 * `*_last_week_kwh` (previous ISO week) plus the lifetime counter. There is no
 * per-day history and no month/year bucket yet, so this module:
 *
 *  - builds an honest daily series (today + yesterday measured, the rest
 *    explicitly unknown),
 *  - reserves a prognosis placeholder for weather-based forecasts,
 *  - estimates the current month / year from the week-to-date daily rate,
 *  - computes the supply mix (grid inputs vs PV) and passes through kWh sold.
 *
 * It is pure (takes `now` as an argument) and asset-agnostic; the blueprint
 * supplies the bucket values and renders the result.
 */

export type EnergyBuckets = {
  /** Energy so far today (partial day). */
  today?: number | null
  /** Energy for the previous full day. */
  yesterday?: number | null
  /** Energy for the current ISO week to date. */
  week?: number | null
  /** Energy for the previous ISO week. */
  lastWeek?: number | null
  /** Lifetime cumulative energy. */
  total?: number | null
}

export type DailyBarKind = 'actual' | 'unknown' | 'prognosis'

export type DailyBar = {
  /** Stable key the UI maps to a localized label (`today`, `yesterday`, `d2`…). */
  key: string
  value: number | null
  kind: DailyBarKind
}

export type SupplyMixEntry = {
  key: string
  value: number | null
  share: number | null
}

export type SupplyMix = {
  total: number | null
  entries: SupplyMixEntry[]
  pvShare: number | null
}

export type MonthEstimate = {
  /** Measured month-to-date (null until a month bucket exists on the edge). */
  measured: number | null
  /** Projected full-month total from the week-to-date daily rate. */
  estimate: number | null
  daysElapsed: number
  daysInMonth: number
}

export type YearEstimate = {
  /** Lifetime cumulative energy (the only long-horizon counter available). */
  lifetime: number | null
  /** Projected full-year total from the week-to-date daily rate. */
  estimate: number | null
  daysElapsed: number
  daysInYear: number
}

export type EnergyStats = {
  /** PV daily bars (today + yesterday measured, the rest unknown). */
  pvDaily: DailyBar[]
  /** Grid daily bars (today + yesterday measured, the rest unknown). */
  gridDaily: DailyBar[]
  /** Alias for `pvDaily` (kept for callers that only track one source). */
  daily: DailyBar[]
  prognosis: DailyBar[]
  weekTotal: number | null
  lastWeekTotal: number | null
  /** Percentage change vs the previous week, or null when not comparable. */
  weekChangePct: number | null
  month: MonthEstimate
  year: YearEstimate
  mix: SupplyMix
  soldKwh: number | null
}

export type EnergyStatsInput = {
  pv: EnergyBuckets
  grid: EnergyBuckets
  /** kWh delivered to consumers (sales meters), cumulative. */
  soldKwh?: number | null
  /** Grid input energy today, one entry per input (1-3). */
  gridInputsToday?: Array<number | null>
  /** Real per-day PV history (oldest → newest) from VictoriaMetrics. */
  pvHistory?: Array<number | null>
  /** Real per-day grid history (oldest → newest) from VictoriaMetrics. */
  gridHistory?: Array<number | null>
  now?: Date
  /** Number of daily bars to render (default 7). */
  days?: number
  /** Number of prognosis placeholders to render (default 5). */
  prognosisDays?: number
}

function num(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** ISO weekday, Monday = 1 … Sunday = 7. */
export function isoWeekDay(date: Date): number {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

/** 1-based day of the year. */
export function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1)
  const now = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  return Math.floor((now - start) / 86_400_000) + 1
}

/** Number of days in the month that contains `date`. */
export function daysInMonth(date: Date): number {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
}

/** Number of days in the year that contains `date`. */
export function daysInYear(date: Date): number {
  const year = date.getUTCFullYear()
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365
}

/**
 * Build the daily bars. Only today and yesterday are measured; the remaining
 * days are explicitly unknown (no per-day history on the edge yet).
 */
export function buildDailySeries(
  buckets: EnergyBuckets,
  days = 7,
  history?: Array<number | null>,
): DailyBar[] {
  const count = Math.max(1, Math.floor(days))
  const bars: DailyBar[] = []
  for (let i = 0; i < count; i += 1) {
    // `history` is oldest → newest; bar `i` is `i` days ago.
    const hist = history && history.length ? history[history.length - 1 - i] ?? null : null
    if (i === 0) bars.push({ key: 'today', value: num(buckets.today) ?? hist, kind: 'actual' })
    else if (i === 1) bars.push({ key: 'yesterday', value: num(buckets.yesterday) ?? hist, kind: 'actual' })
    else if (hist != null) bars.push({ key: `d${i}`, value: hist, kind: 'actual' })
    else bars.push({ key: `d${i}`, value: null, kind: 'unknown' })
  }
  return bars
}

/** Placeholder bars for the upcoming days (weather-based prognosis later). */
export function buildPrognosis(days = 5): DailyBar[] {
  const count = Math.max(0, Math.floor(days))
  const bars: DailyBar[] = []
  for (let i = 1; i <= count; i += 1) bars.push({ key: `p${i}`, value: null, kind: 'prognosis' })
  return bars
}

/** Percentage change from `previous` to `current`, or null when not comparable. */
export function percentChange(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null
  return ((current - previous) / previous) * 100
}

/**
 * Estimate the current month from the week-to-date daily rate. `measured` stays
 * null until the edge exposes a month bucket.
 */
export function estimateMonth(
  weekToDate: number | null,
  now: Date,
): MonthEstimate {
  const daysElapsed = now.getUTCDate()
  const total = daysInMonth(now)
  const weekDays = isoWeekDay(now)
  const week = num(weekToDate)
  const dailyRate = week != null && weekDays > 0 ? week / weekDays : null
  return {
    measured: null,
    estimate: dailyRate != null ? dailyRate * total : null,
    daysElapsed,
    daysInMonth: total,
  }
}

/** Estimate the current year from the week-to-date daily rate. */
export function estimateYear(
  weekToDate: number | null,
  lifetime: number | null,
  now: Date,
): YearEstimate {
  const elapsed = dayOfYear(now)
  const total = daysInYear(now)
  const weekDays = isoWeekDay(now)
  const week = num(weekToDate)
  const dailyRate = week != null && weekDays > 0 ? week / weekDays : null
  return {
    lifetime: num(lifetime),
    estimate: dailyRate != null ? dailyRate * total : null,
    daysElapsed: elapsed,
    daysInYear: total,
  }
}

/**
 * Supply mix: the share of each grid input and of PV in today's supply. Entries
 * with no value are still listed (so the UI can show "no supply" per input).
 */
export function supplyMix(
  gridInputsToday: Array<number | null> | undefined,
  pvToday: number | null,
): SupplyMix {
  const inputs = Array.isArray(gridInputsToday) ? gridInputsToday : []
  const entries: SupplyMixEntry[] = inputs.map((value, i) => ({
    key: `input${i + 1}`,
    value: num(value),
    share: null,
  }))
  const pv = num(pvToday)
  entries.push({ key: 'pv', value: pv, share: null })
  const total = entries.reduce<number | null>((acc, entry) => {
    if (entry.value == null) return acc
    return (acc || 0) + entry.value
  }, null)
  if (total != null && total > 0) {
    for (const entry of entries) {
      entry.share = entry.value != null ? entry.value / total : null
    }
  }
  const pvEntry = entries.find((entry) => entry.key === 'pv')
  return { total, entries, pvShare: pvEntry ? pvEntry.share : null }
}

/** Build the full stats view model from the edge buckets. */
export function buildEnergyStats(input: EnergyStatsInput): EnergyStats {
  const now = input.now || new Date()
  const pv = input.pv || {}
  const grid = input.grid || {}
  const weekTotal = num(grid.week) != null || num(pv.week) != null
    ? (num(grid.week) || 0) + (num(pv.week) || 0)
    : null
  const lastWeekTotal = num(grid.lastWeek) != null || num(pv.lastWeek) != null
    ? (num(grid.lastWeek) || 0) + (num(pv.lastWeek) || 0)
    : null
  return {
    pvDaily: buildDailySeries(pv, input.days ?? 7, input.pvHistory),
    gridDaily: buildDailySeries(grid, input.days ?? 7, input.gridHistory),
    daily: buildDailySeries(pv, input.days ?? 7, input.pvHistory),
    prognosis: buildPrognosis(input.prognosisDays ?? 5),
    weekTotal,
    lastWeekTotal,
    weekChangePct: percentChange(weekTotal, lastWeekTotal),
    month: estimateMonth(weekTotal, now),
    year: estimateYear(weekTotal, num(pv.total), now),
    mix: supplyMix(input.gridInputsToday, num(pv.today)),
    soldKwh: num(input.soldKwh),
  }
}
