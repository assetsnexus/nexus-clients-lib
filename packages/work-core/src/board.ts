/**
 * Kanban board helpers: group tasks into columns and compute the rank for a
 * drag-drop. Pure; the host wires the `anx.tasks.bulk-update` call.
 */
import { rankBetween } from './rank';

export const BOARD_STATUSES = ['open', 'in_progress', 'blocked', 'done', 'cancelled'] as const;

export interface BoardTaskLike {
  id: string;
  status?: string;
  rank?: string | null;
  createdAt?: Date | string;
}

/**
 * Group tasks into board columns by status, each column ordered by `rank` then
 * `createdAt`. A task with an unknown status falls into the first column.
 */
export function groupByStatus<T extends BoardTaskLike>(
  tasks: T[],
  statuses: readonly string[] = BOARD_STATUSES,
): Record<string, T[]> {
  const columns: Record<string, T[]> = {};
  for (const s of statuses) columns[s] = [];
  for (const t of tasks || []) {
    const s = statuses.includes(t.status || '') ? (t.status as string) : statuses[0];
    columns[s].push(t);
  }
  for (const s of statuses) {
    columns[s].sort((a, b) => {
      const ra = a.rank || '';
      const rb = b.rank || '';
      if (ra !== rb) return ra < rb ? -1 : 1;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
  }
  return columns;
}

export interface BoardDropRow {
  taskId: string;
  status: string;
  rank: string;
  expectedRevision?: number;
}

/**
 * Build a bulk-update row for dropping `task` into `status` at `index` of the
 * target column (the column must already exclude the dragged task).
 */
export function dropRow(
  task: { id: string; revision?: number },
  status: string,
  index: number,
  columnTasks: Array<{ rank?: string | null }>,
): BoardDropRow {
  const prev = index > 0 ? columnTasks[index - 1]?.rank : undefined;
  const next = columnTasks[index]?.rank;
  return {
    taskId: task.id,
    status,
    rank: rankBetween(prev, next),
    expectedRevision: task.revision,
  };
}

export interface BoardPhaseLike {
  id: string;
  name: string;
  order?: string | null;
}

export interface PhaseColumn<T> {
  id: string;
  name: string;
  tasks: T[];
}

/**
 * Group tasks into phase columns (ordered by phase `order`), each column ordered
 * by `rank` then `createdAt`. Tasks with no phase (or an unknown phase) go to
 * `unassigned`.
 */
export function groupByPhase<T extends BoardTaskLike & { phaseId?: string | null }>(
  tasks: T[],
  phases: BoardPhaseLike[],
): { phases: PhaseColumn<T>[]; unassigned: T[] } {
  const sorted = [...(phases || [])].sort((a, b) => {
    const oa = a.order || '';
    const ob = b.order || '';
    return oa < ob ? -1 : oa > ob ? 1 : 0;
  });
  const byPhase = new Map<string, T[]>();
  for (const p of sorted) byPhase.set(p.id, []);
  const unassigned: T[] = [];
  for (const t of tasks || []) {
    if (t.phaseId && byPhase.has(t.phaseId)) byPhase.get(t.phaseId)!.push(t);
    else unassigned.push(t);
  }
  const sortColumn = (list: T[]) =>
    list.sort((a, b) => {
      const ra = a.rank || '';
      const rb = b.rank || '';
      if (ra !== rb) return ra < rb ? -1 : 1;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
  for (const list of byPhase.values()) sortColumn(list);
  sortColumn(unassigned);
  return {
    phases: sorted.map((p) => ({ id: p.id, name: p.name, tasks: byPhase.get(p.id) || [] })),
    unassigned,
  };
}

export interface PhaseDropRow {
  taskId: string;
  phaseId: string | null;
  rank: string;
  expectedRevision?: number;
}

/**
 * Build a bulk-update row for dropping `task` into `phaseId` at `index` of the
 * target phase column (the column must already exclude the dragged task).
 */
export function dropRowToPhase(
  task: { id: string; revision?: number },
  phaseId: string | null,
  index: number,
  columnTasks: Array<{ rank?: string | null }>,
): PhaseDropRow {
  const prev = index > 0 ? columnTasks[index - 1]?.rank : undefined;
  const next = columnTasks[index]?.rank;
  return {
    taskId: task.id,
    phaseId,
    rank: rankBetween(prev, next),
    expectedRevision: task.revision,
  };
}
