import type { SeriesPoint } from './types.js'

const UNIT_SEP = '\u001f'

/** Newest samples kept per series after the visible window is applied. */
export const MAX_POINTS_PER_SERIES = 1800

/** Parse Prometheus, legacy `\u001f`, or saved `name@component` keys. */
export function parseSeriesKey(key: string): { name: string; labels: Record<string, string> } {
  if (!key || typeof key !== 'string') return { name: key || '', labels: {} }
  if (key.includes(UNIT_SEP)) {
    const [name, comp] = key.split(UNIT_SEP)
    return { name, labels: comp ? { component: comp } : {} }
  }
  const open = key.indexOf('{')
  if (open > 0 && key.endsWith('}')) {
    const name = key.slice(0, open)
    const body = key.slice(open + 1, -1)
    const labels: Record<string, string> = {}
    const re = /([a-zA-Z_][a-zA-Z0-9_]*)="((?:\\.|[^"\\])*)"/g
    let m: RegExpExecArray | null
    while ((m = re.exec(body))) labels[m[1]] = unescapeLabel(m[2])
    return { name, labels }
  }
  const at = key.indexOf('@')
  if (at > 0) return { name: key.slice(0, at), labels: { component: key.slice(at + 1) } }
  return { name: key, labels: {} }
}

/** Normalize edge `\u001f` component keys to `id@component`. Prometheus keys stay as-is. */
export function normalizeSeriesKey(key: string): string {
  if (!key || typeof key !== 'string') return key
  if (key.includes(UNIT_SEP)) {
    const [base, comp] = key.split(UNIT_SEP)
    return comp ? `${base}@${comp}` : base
  }
  return key
}

export function baseMetricId(id: string): string {
  if (!id || typeof id !== 'string') return id
  return parseSeriesKey(normalizeSeriesKey(id)).name
}

/**
 * Bounded ISO→ms cache. Series timestamps repeat across metrics (one frame
 * stamps many series), so `Date.parse` is called far less often than points
 * are filtered. Unbounded growth is prevented by clearing at the cap.
 */
const TS_CACHE = new Map<string, number>()
const TS_CACHE_MAX = 200_000

export function tsMs(t: unknown): number {
  if (typeof t === 'number') return t
  if (typeof t !== 'string' || !t) return NaN
  const hit = TS_CACHE.get(t)
  if (hit !== undefined) return hit
  const ms = Date.parse(t)
  if (TS_CACHE.size >= TS_CACHE_MAX) TS_CACHE.clear()
  TS_CACHE.set(t, ms)
  return ms
}

export function trimPoints(points: SeriesPoint[], maxPoints = MAX_POINTS_PER_SERIES): SeriesPoint[] {
  if (!Array.isArray(points) || points.length <= maxPoints) return points
  return points.slice(points.length - maxPoints)
}

/** Drop samples older than the visible window, then cap length. */
export function trimPointsSince(
  points: SeriesPoint[],
  fromMs: number,
  maxPoints = MAX_POINTS_PER_SERIES,
): SeriesPoint[] {
  const list = Array.isArray(points) ? points : []
  if (!Number.isFinite(fromMs)) return trimPoints(list, maxPoints)
  // Fast path: the oldest point is already inside the window, so nothing is
  // dropped. Returning the same array keeps downstream identity checks cheap
  // (the panel re-renders charts only when a series actually changed).
  const first = list[0]
  const firstMs = first ? tsMs(first.t) : NaN
  if (Number.isFinite(firstMs) && firstMs >= fromMs) return trimPoints(list, maxPoints)
  const kept = list.filter((p) => {
    const ms = tsMs(p && p.t)
    return Number.isFinite(ms) && ms >= fromMs
  })
  return trimPoints(kept, maxPoints)
}

/** Merge ISO-timestamped points, sort ascending, then trim to max. */
export function mergeTrimPoints(
  existing: SeriesPoint[],
  incoming: SeriesPoint[],
  maxPoints = MAX_POINTS_PER_SERIES,
): SeriesPoint[] {
  const ex = Array.isArray(existing) ? existing : []
  const inc = Array.isArray(incoming) ? incoming : []
  if (!inc.length) return trimPoints(ex, maxPoints)
  if (!ex.length) {
    const only = dedupeByT(inc)
    only.sort((a, b) => tsMs(a.t) - tsMs(b.t))
    return trimPoints(only, maxPoints)
  }
  // Fast path: every incoming point is strictly newer than the newest existing
  // point, so the merge is an append. This is the steady-state live case and
  // avoids rebuilding + sorting the whole series on every flush.
  const lastMs = tsMs(ex[ex.length - 1].t)
  const fresh = dedupeByT(inc)
  let appendable = Number.isFinite(lastMs) && fresh.length > 0
  if (appendable) {
    for (const p of fresh) {
      if (!(tsMs(p.t) > lastMs)) {
        appendable = false
        break
      }
    }
  }
  if (appendable) return trimPoints(ex.concat(fresh), maxPoints)

  const byT = new Map<string, SeriesPoint>()
  for (const p of ex) {
    if (p && p.t) byT.set(p.t, p)
  }
  for (const p of inc) {
    if (p && p.t) byT.set(p.t, p)
  }
  const merged = Array.from(byT.values()).sort((a, b) => tsMs(a.t) - tsMs(b.t))
  return trimPoints(merged, maxPoints)
}

/** Drop duplicate timestamps inside one batch, keeping the last value. */
function dedupeByT(points: SeriesPoint[]): SeriesPoint[] {
  if (points.length < 2) return points.slice()
  const seen = new Set<string>()
  const out: SeriesPoint[] = []
  for (let i = points.length - 1; i >= 0; i -= 1) {
    const p = points[i]
    if (!p || !p.t || seen.has(p.t)) continue
    seen.add(p.t)
    out.push(p)
  }
  return out.reverse()
}

function unescapeLabel(raw: string): string {
  return String(raw)
    .replace(/\\n/g, '\n')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
}
