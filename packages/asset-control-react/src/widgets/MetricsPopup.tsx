import React, { useMemo, useState } from 'react'
import type { SeriesPoint } from '@nexus/live-metrics'
import { groupMetricsByCategory, type MetricCategory } from '@nexus/asset-control'
import { Sparkline } from './Sparkline.js'
import { formatMetric, metricLabel, metricUnit } from './metric-label.js'

const SECTION_LABEL: Record<MetricCategory, string> = {
  control: 'Control / drive',
  config: 'Config',
  other: 'Other',
}

const SECTION_ORDER: MetricCategory[] = ['control', 'config', 'other']

export type MetricsPopupProps = {
  latest: Record<string, number>
  seriesFor: (key: string) => SeriesPoint[]
  onClose: () => void
}

export function MetricsPopup({ latest, seriesFor, onClose }: MetricsPopupProps): React.ReactElement {
  const groups = useMemo(() => groupMetricsByCategory(Object.entries(latest)), [latest])
  const [selected, setSelected] = useState<string | null>(null)
  const [viz, setViz] = useState<'spark' | 'card'>('spark')
  const hasAny = SECTION_ORDER.some((category) => groups[category].length > 0)

  return (
    <div className="nac-popup nac-popup-metrics">
      <header className="nac-popup-bar">
        <strong>Metrics</strong>
        <span className="nac-spacer" />
        <button type="button" className="nac-hud-btn" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="nac-popup-body">
        {hasAny ? (
          SECTION_ORDER.map((category) =>
            groups[category].length ? (
              <div key={category} className={`nac-metric-group nac-metric-group-${category}`}>
                <h5>{SECTION_LABEL[category]}</h5>
                <ul>
                  {groups[category].map(([key, value]) => (
                    <li
                      key={key}
                      className={selected === key ? 'is-selected' : ''}
                      onClick={() => setSelected(key)}
                      title={key}
                    >
                      <span className="nac-metric-label">{metricLabel(key)}</span>
                      <strong>
                        {formatMetric(value)}
                        {metricUnit(key)}
                      </strong>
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

      {selected ? (
        <div className="nac-viz-overlay" onClick={() => setSelected(null)}>
          <div className="nac-viz-card" onClick={(event) => event.stopPropagation()}>
            <header className="nac-viz-bar">
              <strong>{metricLabel(selected)}</strong>
              <span className="nac-spacer" />
              <div className="nac-segmented">
                <button type="button" className={viz === 'spark' ? 'is-active' : ''} onClick={() => setViz('spark')}>
                  Series
                </button>
                <button type="button" className={viz === 'card' ? 'is-active' : ''} onClick={() => setViz('card')}>
                  Card
                </button>
              </div>
              <button type="button" className="nac-hud-btn" onClick={() => setSelected(null)}>
                ×
              </button>
            </header>
            {viz === 'spark' ? (
              <Sparkline points={seriesFor(selected)} />
            ) : (
              <div className="nac-viz-stat">
                <strong>
                  {formatMetric(latest[selected] ?? NaN)}
                  {metricUnit(selected)}
                </strong>
                <span className="nac-muted">{selected}</span>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
