/**
 * Draft (floating revision) state machine and review-queue shaping.
 *
 * A draft is a proposed change to a task/project/milestone/comment. It is
 * visible only to its author (and, for a headless agent, the user it acted on
 * behalf of) until a human submits it for review. The backend enforces the
 * transitions; these helpers let the UI show the right actions.
 */

export type WorkDraftStatus =
  | 'draft'
  | 'review_pending'
  | 'approved'
  | 'applied'
  | 'discarded'
  | 'deprecated';

export type WorkDraftTargetKind = 'task' | 'project' | 'milestone' | 'comment';

export const DRAFT_TRANSITIONS: Record<WorkDraftStatus, WorkDraftStatus[]> = {
  draft: ['review_pending', 'discarded'],
  review_pending: ['approved', 'discarded'],
  approved: ['applied', 'discarded'],
  applied: [],
  discarded: [],
  deprecated: [],
};

export function canDraftTransition(from: WorkDraftStatus, to: WorkDraftStatus): boolean {
  if (from === to) return true;
  return (DRAFT_TRANSITIONS[from] || []).includes(to);
}

/** A draft is editable while it is still a draft. */
export function isDraftEditable(status: WorkDraftStatus): boolean {
  return status === 'draft';
}

/** A draft is reviewable while it is pending review. */
export function isDraftReviewable(status: WorkDraftStatus): boolean {
  return status === 'review_pending';
}

/** A draft is applicable once approved. */
export function isDraftApplicable(status: WorkDraftStatus): boolean {
  return status === 'approved';
}

const DRAFT_STATUS_LABELS: Record<WorkDraftStatus, string> = {
  draft: 'Draft',
  review_pending: 'Awaiting review',
  approved: 'Approved',
  applied: 'Applied',
  discarded: 'Discarded',
  deprecated: 'Deprecated',
};

export function draftStatusLabel(status: WorkDraftStatus): string {
  return DRAFT_STATUS_LABELS[status] || status;
}

export interface DraftLike {
  id: string;
  targetKind: WorkDraftTargetKind;
  targetId?: string;
  status: WorkDraftStatus;
  authorLabel?: string;
  updatedAt?: Date | string;
}

export interface DraftReviewQueueItem {
  id: string;
  targetKind: WorkDraftTargetKind;
  targetId?: string;
  authorLabel: string;
  statusLabel: string;
  updatedAt?: Date | string;
}

/** Shape the reviewer's queue: only `review_pending` drafts, newest first. */
export function buildReviewQueue(drafts: DraftLike[]): DraftReviewQueueItem[] {
  return drafts
    .filter((d) => d.status === 'review_pending')
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .map((d) => ({
      id: d.id,
      targetKind: d.targetKind,
      targetId: d.targetId,
      authorLabel: d.authorLabel || 'Agent',
      statusLabel: draftStatusLabel(d.status),
      updatedAt: d.updatedAt,
    }));
}
