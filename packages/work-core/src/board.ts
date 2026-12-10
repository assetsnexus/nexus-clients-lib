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
