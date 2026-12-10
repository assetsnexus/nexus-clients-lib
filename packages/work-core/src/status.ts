/**
 * Task status transitions (client-side preview only; the backend is the
 * authority). Mirrors the default workflow a project uses when it has no custom
 * `statusSet`/`transitions`.
 */

export type WorkTaskStatus = 'open' | 'in_progress' | 'blocked' | 'done' | 'cancelled';

export const WORK_TASK_STATUSES: WorkTaskStatus[] = [
  'open',
  'in_progress',
  'blocked',
  'done',
  'cancelled',
];

/**
 * Default allowed transitions. A project may override this with its own
 * `transitions` map; pass it as the third argument to `canTransition`.
 */
export const DEFAULT_STATUS_TRANSITIONS: Record<WorkTaskStatus, WorkTaskStatus[]> = {
  open: ['in_progress', 'blocked', 'done', 'cancelled'],
  in_progress: ['open', 'blocked', 'done', 'cancelled'],
  blocked: ['open', 'in_progress', 'done', 'cancelled'],
  done: ['open'],
  cancelled: ['open'],
};

export function canTransition(
  from: WorkTaskStatus,
  to: WorkTaskStatus,
  transitions: Record<string, string[]> = DEFAULT_STATUS_TRANSITIONS,
): boolean {
  if (from === to) return true;
  const allowed = transitions[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

/** Terminal statuses (a row is "closed" once it reaches one of these). */
export function isTerminalStatus(status: WorkTaskStatus): boolean {
  return status === 'done' || status === 'cancelled';
}
