/**
 * Draft review queue (React).
 *
 * Presentational: the host fetches `anx.work.draft.list-for-reviewer` and wires
 * the actions; this renders the queue from `@nexus/work-core` (only
 * `review_pending` drafts, newest first).
 */
import { useMemo } from 'react';
import { buildReviewQueue, type DraftLike } from '@nexus/work-core';

export interface DraftReviewQueueProps {
  drafts: DraftLike[];
  onApprove?: (id: string) => void;
  onApply?: (id: string) => void;
  onDiscard?: (id: string) => void;
  emptyLabel?: string;
}

export function DraftReviewQueue({
  drafts,
  onApprove,
  onApply,
  onDiscard,
  emptyLabel,
}: DraftReviewQueueProps) {
  const queue = useMemo(() => buildReviewQueue(drafts), [drafts]);

  if (!queue.length) {
    return (
      <div className="nexus-work-draft-queue nexus-work-draft-queue--empty">
        {emptyLabel ?? 'No drafts awaiting review'}
      </div>
    );
  }

  return (
    <ul className="nexus-work-draft-queue">
      {queue.map((item) => (
        <li key={item.id} className="nexus-work-draft-queue__row">
          <span className="nexus-work-draft-queue__kind">{item.targetKind}</span>
          <span className="nexus-work-draft-queue__author">{item.authorLabel}</span>
          <span className="nexus-work-draft-queue__status">{item.statusLabel}</span>
          <span className="nexus-work-draft-queue__actions">
            {onApprove ? (
              <button type="button" onClick={() => onApprove(item.id)}>
                Approve
              </button>
            ) : null}
            {onApply ? (
              <button type="button" onClick={() => onApply(item.id)}>
                Apply
              </button>
            ) : null}
            {onDiscard ? (
              <button type="button" onClick={() => onDiscard(item.id)}>
                Discard
              </button>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
