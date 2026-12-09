/**
 * Soft delete / trash helpers.
 *
 * `anx.tasks.delete` soft-deletes; a row stays in the trash for a retention
 * window, then the retention cron hard-deletes it. These helpers decide what
 * the UI may offer for a trashed row.
 */
import { canManage, type WorkActor } from './identity';

export interface SoftDeletable {
  deletedAt?: Date | string | null;
  createdByUserId?: string;
  assignedUserId?: string;
}

export function isDeleted(row: SoftDeletable): boolean {
  return row.deletedAt != null;
}

/** Restore is allowed for an admin/owner, or the author/assignee. */
export function canRestore(row: SoftDeletable, actor: WorkActor): boolean {
  if (!isDeleted(row)) return false;
  if (canManage(actor)) return true;
  return (
    !!actor.userId &&
    (row.createdByUserId === actor.userId || row.assignedUserId === actor.userId)
  );
}

/** Hard delete is admin/owner only, and only for an already-trashed row. */
export function canPurge(row: SoftDeletable, actor: WorkActor): boolean {
  return isDeleted(row) && canManage(actor);
}

export interface TrashSummary {
  total: number;
  restorable: number;
  purgeable: number;
}

export function trashSummary(rows: SoftDeletable[], actor: WorkActor): TrashSummary {
  const deleted = rows.filter(isDeleted);
  return {
    total: deleted.length,
    restorable: deleted.filter((r) => canRestore(r, actor)).length,
    purgeable: deleted.filter((r) => canPurge(r, actor)).length,
  };
}
