/**
 * Gantt chart (React, pure SVG).
 *
 * Renders planned / actual / baseline bars, milestone diamonds and dependency
 * arrows from `buildGanttRows` (the same rows a report reuses). No dependencies.
 */
import { useMemo } from 'react';
import {
  buildGanttRows,
  type GanttBaselineLike,
  type GanttDependencyLike,
  type GanttMilestoneLike,
  type GanttPhaseLike,
  type GanttSpan,
  type GanttTaskLike,
} from '@nexus/work-core';

export interface WorkGanttChartProps {
  tasks: GanttTaskLike[];
  baseline?: GanttBaselineLike | null;
  milestones?: GanttMilestoneLike[];
  phases?: GanttPhaseLike[];
  dependencies?: GanttDependencyLike[];
  onOpen?: (id: string) => void;
  emptyLabel?: string;
}

const ROW_H = 34;
const LABEL_W = 200;
const TIMELINE_W = 760;
const PAD = 10;
const HEADER_H = 22;

export function WorkGanttChart({
  tasks,
  baseline,
  milestones,
  phases,
  dependencies,
  onOpen,
  emptyLabel,
}: WorkGanttChartProps) {
  const model = useMemo(
    () => buildGanttRows(tasks, { baseline, milestones, phases, dependencies }),
    [tasks, baseline, milestones, phases, dependencies],
  );

  if (!model.rows.length) {
    return <div className="nexus-work-gantt nexus-work-gantt--empty">{emptyLabel ?? 'No tasks'}</div>;
  }

  const range = model.range;
  const startMs = range ? range.start.getTime() : Date.now();
  const endMs = range ? range.end.getTime() : startMs + 86_400_000;
  const spanMs = Math.max(1, endMs - startMs);
  const x = (d: Date) => LABEL_W + PAD + ((d.getTime() - startMs) / spanMs) * (TIMELINE_W - PAD * 2);
  const width = LABEL_W + TIMELINE_W;
  const height = HEADER_H + model.rows.length * ROW_H + 8;
  const rowY = (i: number) => HEADER_H + i * ROW_H;

  const bar = (s: GanttSpan | null, y: number, h: number, cls: string) =>
    s ? (
      <rect
        className={cls}
        x={x(s.start)}
        y={y}
        width={Math.max(2, x(s.end) - x(s.start))}
        height={h}
        rx={2}
      />
    ) : null;

  return (
    <div className="nexus-work-gantt">
      <svg width={width} height={height} role="img" aria-label="Gantt chart">
        <text className="nexus-work-gantt__axis" x={LABEL_W + PAD} y={14}>
          {range ? `${range.start.toISOString().slice(0, 10)} → ${range.end.toISOString().slice(0, 10)}` : ''}
        </text>
        {model.rows.map((row, i) => {
          const y = rowY(i);
          return (
            <g key={row.id} onClick={() => onOpen?.(row.id)} style={{ cursor: onOpen ? 'pointer' : undefined }}>
              <text className="nexus-work-gantt__label" x={0} y={y + 20}>
                {row.phaseName ? `${row.phaseName} · ` : ''}
                {row.title}
              </text>
              {bar(row.baseline, y + 4, 6, 'nexus-work-gantt__baseline')}
              {bar(row.planned, y + 12, 8, 'nexus-work-gantt__planned')}
              {bar(row.actual, y + 22, 5, 'nexus-work-gantt__actual')}
              {row.milestones.map((m) => (
                <polygon
                  key={m.id}
                  className="nexus-work-gantt__milestone"
                  points={`${x(m.date)},${y + 10} ${x(m.date) + 5},${y + 16} ${x(m.date)},${y + 22} ${x(m.date) - 5},${y + 16}`}
                >
                  <title>{m.name}</title>
                </polygon>
              ))}
            </g>
          );
        })}
        {model.rows.map((row, i) =>
          row.dependencies.map((dep) => {
            const toIndex = model.rows.findIndex((r) => r.id === dep.to);
            const from = row.planned;
            const to = toIndex >= 0 ? model.rows[toIndex].planned : null;
            if (!from || !to) return null;
            const x1 = x(from.end);
            const y1 = rowY(i) + 16;
            const x2 = x(to.start);
            const y2 = rowY(toIndex) + 16;
            return (
              <line
                key={`${dep.from}-${dep.to}`}
                className="nexus-work-gantt__dep"
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
              />
            );
          }),
        )}
      </svg>
    </div>
  );
}
