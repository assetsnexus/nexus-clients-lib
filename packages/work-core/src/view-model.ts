/**
 * View-model helpers for the work UI.
 *
 * Pure shaping so the portal, the Nexus app and the desktop app render the same
 * rows and the same affordances. The backend is the authority; these helpers
 * only decide what to show.
 */
import { identityLabel, type WorkActor } from './identity';
import { canPurge, canRestore, isDeleted, trashSummary, type SoftDeletable } from './soft-delete';

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  done: 'Done',
  cancelled: 'Cancelled',
  active: 'Active',
  archived: 'Archived',
};

const PRIORITY_LABELS: Record<string, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export function statusLabel(status: string | undefined): string {
  const key = String(status || 'open').toLowerCase();
  return STATUS_LABELS[key] || key;
}

export function priorityLabel(priority: string | undefined): string {
  const key = String(priority || 'normal').toLowerCase();
  return PRIORITY_LABELS[key] || key;
}

export interface WorkRowLike extends SoftDeletable {
  id: string;
  title?: string;
  name?: string;
  status?: string;
  priority?: string;
}

export interface WorkRow {
  id: string;
  label: string;
  status: string;
  statusLabel: string;
  priority: string;
  priorityLabel: string;
  identityBadge: string;
  isDeleted: boolean;
  canRestore: boolean;
  canPurge: boolean;
}

export function buildWorkRow(row: WorkRowLike, actor: WorkActor, orgName?: string): WorkRow {
  return {
    id: row.id,
    label: row.title || row.name || row.id,
    status: row.status || 'open',
    statusLabel: statusLabel(row.status),
    priority: row.priority || 'normal',
    priorityLabel: priorityLabel(row.priority),
    identityBadge: identityLabel(actor, orgName),
    isDeleted: isDeleted(row),
    canRestore: canRestore(row, actor),
    canPurge: canPurge(row, actor),
  };
}

export interface WorkTrashView {
  items: WorkRow[];
  summary: { total: number; restorable: number; purgeable: number };
}

/** Trash view: only deleted rows, with the caller's restore/purge affordances. */
export function buildTrashView(
  rows: WorkRowLike[],
  actor: WorkActor,
  orgName?: string,
): WorkTrashView {
  const deleted = rows.filter(isDeleted);
  return {
    items: deleted.map((r) => buildWorkRow(r, actor, orgName)),
    summary: trashSummary(rows, actor),
  };
}
