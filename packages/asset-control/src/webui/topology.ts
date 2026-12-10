/**
 * Generic SVG topology helpers for asset webviews.
 *
 * Asset UIs draw a schematic (PV → inverter → battery → outputs, or
 * motor → drive → wheel, etc.) as inline SVG. These helpers build the nodes,
 * wires and state labels without knowing the asset type; the blueprint supplies
 * the coordinates and the metric values.
 */

import { formatMetric } from './format.js'

/** A formatter used by the SVG helpers; defaults to the SDK `formatMetric`. */
export type SvgFormat = (value: number | null | undefined, unit?: string, digits?: number) => string

const defaultFormat: SvgFormat = (value, unit, digits) =>
  formatMetric(value, unit, digits != null ? { digits } : {})

/** Escape text for safe insertion into SVG/HTML. */
export function escapeHtml(value: unknown): string {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Dashed-flow wire style: faster for more power/current, dim when idle.
 * `reverse` flips the flow direction (charge vs discharge, import vs export).
 */
export function flowStyle(value: number | null | undefined, color: string, base = 2000, reverse = false): string {
  const magnitude = Math.abs(Number(value) || 0)
  // Keep the route visible (colored, dim) even when idle — a missing color made
  // the PV→inverter wires invisible at 0 W.
  if (!magnitude) return `stroke: ${color}; stroke-dasharray: 6 10; opacity: 0.35;`
  const duration = Math.max(0.4, Math.min(3, base / magnitude))
  const dir = reverse ? 'animation-direction: reverse;' : ''
  return `stroke: ${color}; --flow: ${duration.toFixed(2)}s; ${dir}`
}

export type FlowColorMode = 'single' | 'rainbow'

export type FlowColorOptions = {
  /** `single` keeps one color; `rainbow` maps the value across a cool→warm ramp. */
  mode?: FlowColorMode
  /** Base color for `single` (and the fallback for non-finite values). */
  color?: string
  /** Lower bound of the color range (default 0). */
  min?: number | null
  /** Upper bound of the color range (default max(|value|, 1)). */
  max?: number | null
}

/**
 * Map a metric value to a wire color. `single` returns the fixed color;
 * `rainbow` maps the normalized value (min..max) to a cool→warm hue ramp
 * (blue → green → red). Bounds default to the blueprint's metric range when
 * supplied, else `0..max(|value|, 1)`.
 */
export function flowColor(value: number | null | undefined, options: FlowColorOptions = {}): string {
  const fixed = options.color || '#4f9cf9'
  if ((options.mode || 'single') === 'single') return fixed
  if (value == null) return fixed
  const v = Number(value)
  if (!Number.isFinite(v)) return fixed
  const min = options.min != null && Number.isFinite(Number(options.min)) ? Number(options.min) : 0
  const max =
    options.max != null && Number.isFinite(Number(options.max))
      ? Number(options.max)
      : Math.max(Math.abs(v), 1)
  const span = max - min
  const t = span > 0 ? Math.max(0, Math.min(1, (v - min) / span)) : 0
  // Cool (blue 210°) → green (120°) → warm (red 0°).
  const hue = 210 - t * 210
  return `hsl(${Math.round(hue)} 85% 55%)`
}

/**
 * SVG arrow marker that inherits the path's stroke color (`context-stroke`).
 * Add it once to the topology `<defs>`; `flowWire` references it by id.
 */
export function flowArrowDef(id = 'anx-arrow'): string {
  return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="context-stroke"/></marker>`
}

export type FlowWireOptions = {
  /** SVG path data. */
  d: string
  /** Metric value that drives the dash speed (power/current). */
  speedValue?: number | null
  /** Metric value that drives the color (defaults to `speedValue`). */
  colorValue?: number | null
  color?: string
  colorMode?: FlowColorMode
  min?: number | null
  max?: number | null
  base?: number
  reverse?: boolean
  /** Force the stale look (no power / no data). Defaults to speedValue == 0/null. */
  stale?: boolean
  /** Arrow marker id (default `anx-arrow`). */
  arrowId?: string
  className?: string
}

/**
 * A topology wire driven by a metric: dash speed from `speedValue`, color from
 * `colorValue` (single or rainbow), an arrow at the end showing flow direction,
 * and a dim/stale look when there is no power.
 */
export function flowWire(options: FlowWireOptions): string {
  const speed = options.speedValue
  const magnitude = Math.abs(Number(speed) || 0)
  const stale = options.stale ?? (!Number.isFinite(Number(speed)) || magnitude === 0)
  const stroke = flowColor(options.colorValue ?? speed, {
    mode: options.colorMode,
    color: options.color,
    min: options.min,
    max: options.max,
  })
  const cls = `wire${stale ? ' stale' : ''}${options.className ? ` ${options.className}` : ''}`
  const arrowId = options.arrowId || 'anx-arrow'
  // Forward flow points along the path (`marker-end`); reversed flow (charge vs
  // discharge, import vs export) points back toward the start (`marker-start`
  // with `auto-start-reverse`).
  const marker = stale
    ? ''
    : options.reverse
      ? ` marker-start="url(#${arrowId})"`
      : ` marker-end="url(#${arrowId})"`
  const style = stale
    ? `stroke: var(--muted); stroke-dasharray: 6 10; opacity: 0.35;`
    : flowStyle(speed, stroke, options.base, options.reverse)
  return `<path class="${cls}" d="${options.d}"${marker} style="${style}"/>`
}

/** An SVG `<text>` element. */
export function svgText(x: number, y: number, text: unknown, cls = '', anchor = ''): string {
  const a = anchor ? ` text-anchor="${anchor}"` : ''
  return `<text x="${x}" y="${y}" class="${cls}"${a}>${escapeHtml(text)}</text>`
}

/** A titled node box with one line of text per entry in `lines`. */
export function svgBox(
  x: number,
  y: number,
  w: number,
  h: number,
  title: unknown,
  lines: unknown[],
  cls = '',
): string {
  const body = lines
    .map((line, i) => svgText(x + 12, y + 42 + i * 20, line, 'node-value'))
    .join('')
  return `<g class="node ${cls}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/>${svgText(
    x + 12,
    y + 22,
    title,
    'node-title',
  )}${body}</g>`
}

export type SvgPack = {
  label?: string
  soc?: number | null
  voltage?: number | null
  current?: number | null
}

/** A battery-pack node with a SoC bar. */
export function svgPack(
  x: number,
  y: number,
  w: number,
  h: number,
  pack: SvgPack,
  format: SvgFormat = defaultFormat,
): string {
  const soc = pack.soc != null ? Math.max(0, Math.min(100, Number(pack.soc))) : 0
  const barW = Math.max(0, (w - 24) * (soc / 100))
  const label = pack.label || 'Pack'
  const socText = format(pack.soc, '%', 0)
  const detail = `${format(pack.voltage, 'V')} · ${format(pack.current, 'A')}`
  return `<g class="node pack"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/>${svgText(
    x + 12,
    y + 20,
    label,
    'node-title',
  )}${svgText(x + w - 12, y + 20, socText, 'node-title pack-soc-text', 'end')}<rect x="${
    x + 12
  }" y="${y + 28}" width="${w - 24}" height="7" rx="3.5" class="soc-track"/><rect x="${
    x + 12
  }" y="${y + 28}" width="${barW}" height="7" rx="3.5" class="soc-fill"/>${svgText(
    x + 12,
    y + 52,
    detail,
    'node-value',
  )}</g>`
}

export type ElementState = 'ok' | 'open' | 'no_supply' | 'unknown'

/**
 * Infer a series protective element's state from an upstream (device) and a
 * downstream (meter) voltage. Generic for any asset: a live upstream with a
 * dead downstream means the element (fuse / RCD / relay) is open; both dead
 * means no supply / no cable.
 */
export function seriesElementState(
  upstreamV: number | null | undefined,
  downstreamV: number | null | undefined,
  liveThreshold = 50,
): { state: ElementState; label: string } {
  const up = upstreamV != null && upstreamV > liveThreshold
  const down = downstreamV != null && downstreamV > liveThreshold
  if (up && down) return { state: 'ok', label: 'OK' }
  if (up && !down) return { state: 'open', label: 'Blown' }
  if (!up && !down) return { state: 'no_supply', label: 'No supply' }
  return { state: 'unknown', label: '—' }
}
