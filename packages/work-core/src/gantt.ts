/**
 * Gantt row computation (pure).
 *
 * Turns tasks + an optional baseline + milestones + phases + dependencies into
 * render-ready rows with planned / actual / baseline spans. The same rows drive
 * the chart and a generated report, so there is one computation and no drift.
 */

export interface GanttTaskLike {
  id: string;
  title: string;
  startDate?: Date | string | null;
  dueDate?: Date | string | null;
  createdAt?: Date | string | null;
  completedAt?: Date | string | null;
  updatedAt?: Date | string | null;
  status?: string;
  priority?: string;
  phaseId?: string | null;
  assignedUserId?: string;
  assignedAiEmployeeId?: string;
}

export interface GanttBaselineLike {
  entries: Array<{ taskId: string; startDate?: Date | string | null; dueDate?: Date | string | null }>;
}

export interface GanttMilestoneLike {
  id: string;
  name: string;
  dueDate?: Date | string | null;
}

export interface GanttPhaseLike {
  id: string;
  name: string;
  order?: string | null;
}

export interface GanttDependencyLike {
  from: string;
  to: string;
  kind: string;
}

export interface GanttSpan {
  start: Date;
  end: Date;
}

export interface GanttRow {
  id: string;
  title: string;
  phaseId: string | null;
  phaseName: string | null;
  planned: GanttSpan | null;
  actual: GanttSpan | null;
  baseline: GanttSpan | null;
  status?: string;
  priority?: string;
  assignee?: string;
  milestones: Array<{ id: string; name: string; date: Date }>;
  dependencies: Array<{ from: string; to: string; kind: string }>;
}

export interface GanttModel {
  rows: GanttRow[];
  range: GanttSpan | null;
  phases: Array<{ id: string; name: string }>;
}

function toDate(v: Date | string | null | undefined): Date | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function span(start: Date | null, end: Date | null): GanttSpan | null {
  if (!start || !end) return null;
  return start.getTime() <= end.getTime() ? { start, end } : { start: end, end: start };
}

export function buildGanttRows(
  tasks: GanttTaskLike[],
  opts?: {
    baseline?: GanttBaselineLike | null;
    milestones?: GanttMilestoneLike[];
    phases?: GanttPhaseLike[];
    dependencies?: GanttDependencyLike[];
  },
): GanttModel {
  const phaseById = new Map<string, GanttPhaseLike>();
  for (const p of opts?.phases || []) phaseById.set(p.id, p);
  const baselineByTask = new Map<string, { startDate?: Date | string | null; dueDate?: Date | string | null }>();
  for (const e of opts?.baseline?.entries || []) baselineByTask.set(e.taskId, e);
  const depByTask = new Map<string, Array<{ from: string; to: string; kind: string }>>();
  const taskIds = new Set((tasks || []).map((t) => t.id));
  for (const d of opts?.dependencies || []) {
    if (!taskIds.has(d.from) || !taskIds.has(d.to)) continue;
    const list = depByTask.get(d.from) || [];
    list.push({ from: d.from, to: d.to, kind: d.kind });
    depByTask.set(d.from, list);
  }

  let min: Date | null = null;
  let max: Date | null = null;
  const bump = (d: Date | null) => {
    if (!d) return;
    if (!min || d.getTime() < min.getTime()) min = d;
    if (!max || d.getTime() > max.getTime()) max = d;
  };

  const rows: GanttRow[] = (tasks || []).map((t) => {
    const planned = span(toDate(t.startDate), toDate(t.dueDate));
    const actual = span(toDate(t.createdAt), toDate(t.completedAt) ?? toDate(t.updatedAt));
    const base = baselineByTask.get(t.id);
    const baseline = base ? span(toDate(base.startDate), toDate(base.dueDate)) : null;
    const phase = t.phaseId ? phaseById.get(t.phaseId) : undefined;
    const milestones = (opts?.milestones || [])
      .filter((m) => {
        const d = toDate(m.dueDate);
        return d && planned && d.getTime() >= planned.start.getTime() && d.getTime() <= planned.end.getTime();
      })
      .map((m) => ({ id: m.id, name: m.name, date: toDate(m.dueDate)! }));
    for (const s of [planned, actual, baseline]) {
      if (s) {
        bump(s.start);
        bump(s.end);
      }
    }
    return {
      id: t.id,
      title: t.title,
      phaseId: t.phaseId ?? null,
      phaseName: phase ? phase.name : null,
      planned,
      actual,
      baseline,
      status: t.status,
      priority: t.priority,
      assignee: t.assignedAiEmployeeId || t.assignedUserId,
      milestones,
      dependencies: depByTask.get(t.id) || [],
    };
  });

  const phases = [...(opts?.phases || [])]
    .sort((a, b) => {
      const oa = a.order || '';
      const ob = b.order || '';
      return oa < ob ? -1 : oa > ob ? 1 : 0;
    })
    .map((p) => ({ id: p.id, name: p.name }));

  return { rows, range: min && max ? { start: min, end: max } : null, phases };
}

function isoDay(d?: Date | null): string {
  return d ? d.toISOString().slice(0, 10) : '';
}

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/**
 * Render a Gantt model as CSV (report generation). The same rows the chart
 * renders, so a report never drifts from the view.
 */
export function ganttToCsv(model: GanttModel): string {
  const header = [
    'id',
    'title',
    'phase',
    'plannedStart',
    'plannedEnd',
    'actualStart',
    'actualEnd',
    'baselineStart',
    'baselineEnd',
    'status',
    'priority',
    'assignee',
  ];
  const rows = model.rows.map((r) => [
    r.id,
    r.title,
    r.phaseName || '',
    isoDay(r.planned?.start),
    isoDay(r.planned?.end),
    isoDay(r.actual?.start),
    isoDay(r.actual?.end),
    isoDay(r.baseline?.start),
    isoDay(r.baseline?.end),
    r.status || '',
    r.priority || '',
    r.assignee || '',
  ]);
  return [header, ...rows].map((row) => row.map((c) => csvCell(String(c))).join(',')).join('\n');
}
