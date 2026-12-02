import React, { useMemo } from 'react'
import { groupMetricsByCategory, type MetricCategory } from '@nexus/asset-control'

const SECTION_LABEL: Record<MetricCategory, string> = {
  control: 'Control / drive',
  config: 'Config',
  other: 'Other',
}

const SECTION_ORDER: MetricCategory[] = ['control', 'config', 'other']

export function MetricsWidget({ latest }: { latest: Record<string, number> }): React.ReactElement {
  const groups = useMemo(() => groupMetricsByCategory(Object.entries(latest)), [latest])
  const hasAny = SECTION_ORDER.some((category) => groups[category].length > 0)

  return (
    <div className="nac-metrics">
      <h4>Live metrics</h4>
      {hasAny ? (
        SECTION_ORDER.map((category) =>
          groups[category].length ? (
            <div key={category} className={`nac-metric-group nac-metric-group-${category}`}>
              <h5>{SECTION_LABEL[category]}</h5>
              <ul>
                {groups[category].slice(0, 12).map(([key, value]) => (
                  <li key={key}>
                    <span className="nac-metric-key" title={key}>
                      {key}
                    </span>
                    <strong>{Number.isFinite(value) ? value.toFixed(2) : '—'}</strong>
                  </li>
                ))}
              </ul>
            </div>
          ) : null,
        )
      ) : (
        <p className="nac-muted">No metrics yet</p>
      )}
    </div>
  )
}
