import { describe, expect, it } from 'vitest';
import {
  buildReviewQueue,
  canDraftTransition,
  draftStatusLabel,
  isDraftApplicable,
  isDraftEditable,
  isDraftReviewable,
} from './draft';

describe('draft state machine', () => {
  it('allows the happy path draft -> review -> approved -> applied', () => {
    expect(canDraftTransition('draft', 'review_pending')).toBe(true);
    expect(canDraftTransition('review_pending', 'approved')).toBe(true);
    expect(canDraftTransition('approved', 'applied')).toBe(true);
  });

  it('rejects skipping review', () => {
    expect(canDraftTransition('draft', 'approved')).toBe(false);
    expect(canDraftTransition('draft', 'applied')).toBe(false);
  });

  it('allows discarding from any open state but not from applied', () => {
    expect(canDraftTransition('draft', 'discarded')).toBe(true);
    expect(canDraftTransition('review_pending', 'discarded')).toBe(true);
    expect(canDraftTransition('applied', 'discarded')).toBe(false);
  });

  it('reports the right affordances per status', () => {
    expect(isDraftEditable('draft')).toBe(true);
    expect(isDraftEditable('review_pending')).toBe(false);
    expect(isDraftReviewable('review_pending')).toBe(true);
    expect(isDraftApplicable('approved')).toBe(true);
  });

  it('labels statuses', () => {
    expect(draftStatusLabel('review_pending')).toBe('Awaiting review');
    expect(draftStatusLabel('applied')).toBe('Applied');
  });
});

describe('buildReviewQueue', () => {
  it('keeps only review_pending drafts, newest first', () => {
    const queue = buildReviewQueue([
      { id: 'a', targetKind: 'task', status: 'draft', updatedAt: '2026-01-01' },
      { id: 'b', targetKind: 'task', status: 'review_pending', updatedAt: '2026-01-03' },
      { id: 'c', targetKind: 'project', status: 'review_pending', updatedAt: '2026-01-02' },
      { id: 'd', targetKind: 'task', status: 'applied', updatedAt: '2026-01-04' },
    ]);
    expect(queue.map((q) => q.id)).toEqual(['b', 'c']);
    expect(queue[0].statusLabel).toBe('Awaiting review');
    expect(queue[0].authorLabel).toBe('Agent');
  });
});
