import React from 'react'
import type { SeriesPoint } from '@nexus/live-metrics'

export function Sparkline({
  points,
  width = 240,
  height = 56,
}: {
  points: SeriesPoint[]
  width?: number
  height?: number
}): React.ReactElement {
  if (!points || points.length < 2) {
    return <div className="nac-spark-empty">No data yet</div>
  }
  const values = points.map((p) => p.v)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const step = width / (points.length - 1)
  const path = points
    .map((p, i) => {
      const x = i * step
      const y = height - ((p.v - min) / span) * (height - 4) - 2
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg
      className="nac-spark"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="metric time series"
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  )
}
