/** Human label for a metric key: last segment, de-snaked, title-cased. */
export function metricLabel(key: string): string {
  const base = key.split('{')[0].split('@')[0]
  const parts = base.split('.')
  const last = parts[parts.length - 1] || base
  return last
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim()
}

/** Unit suffix from a metric key (best-effort). */
export function metricUnit(key: string): string {
  const base = key.split('{')[0].split('@')[0].toLowerCase()
  if (/(_pct|percent|percentage)$/.test(base)) return '%'
  if (/(_a|_amp|_ampere|ampere|amps)$/.test(base)) return 'A'
  if (/(_v|_volt|voltage|volts)$/.test(base)) return 'V'
  if (/(_w|_watt|power_w|watts)$/.test(base)) return 'W'
  if (/(_c|_celsius|temp_c)$/.test(base)) return '°C'
  if (/(_wh|_kwh)$/.test(base)) return 'Wh'
  if (/(_ms)$/.test(base)) return 'ms'
  if (/(_s|_sec|seconds)$/.test(base)) return 's'
  if (/(_mps|_m_s)$/.test(base)) return 'm/s'
  return ''
}

export function formatMetric(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) >= 100) return value.toFixed(0)
  if (Math.abs(value) >= 10) return value.toFixed(1)
  return value.toFixed(2)
}
