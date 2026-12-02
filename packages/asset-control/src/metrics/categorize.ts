/**
 * Classify a metric key as a physical **control/drive** metric or a **config**
 * metric (limits, rated values, settings — e.g. an inverter's max input
 * ampere). Everything else is `other` (telemetry).
 *
 * The classifier is deliberately heuristic: the asset node's metric catalog
 * carries a `category` for many metrics, but the live stream may include
 * protocol-mapped keys that are not in the catalog. The UI groups by this
 * classifier so a config value never sits next to a live drive value.
 */

export type MetricCategory = 'control' | 'config' | 'other'

const CONFIG_RE =
  /(^|[._])(config|configuration|settings?|limit|limits|max|min|rated|nominal|capacity|threshold|setpoint|calibration|param|parameter)([._]|$)/i

const CONTROL_RE =
  /(^|[._])(drive|motor|wheel|speed|rpm|velocity|steer|throttle|axis|controller|joint|arm|gripper|pan|tilt|yaw|pitch|roll|servo|actuator|cmd|command)([._]|$)/i

/** Strip a Prometheus label set / component suffix before matching. */
function baseKey(key: string): string {
  return String(key || '')
    .split('{')[0]
    .split('@')[0]
}

export function categorizeMetric(key: string): MetricCategory {
  const base = baseKey(key)
  if (!base) return 'other'
  // Config wins over control: `motor.max_current` is a limit, not a drive value.
  if (CONFIG_RE.test(base)) return 'config'
  if (CONTROL_RE.test(base)) return 'control'
  return 'other'
}

/** Group metric entries by category, preserving insertion order. */
export function groupMetricsByCategory(
  entries: Array<[string, number]>,
): Record<MetricCategory, Array<[string, number]>> {
  const groups: Record<MetricCategory, Array<[string, number]>> = {
    control: [],
    config: [],
    other: [],
  }
  for (const entry of entries) groups[categorizeMetric(entry[0])].push(entry)
  return groups
}
