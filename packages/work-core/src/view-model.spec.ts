import { describe, expect, it } from 'vitest';
import { buildTrashView, buildWorkRow, priorityLabel, statusLabel } from './view-model';

const admin = { userId: 'admin', orgId: 'o1', isOrgAdmin: true };
const member = { userId: 'u1', orgId: 'o1' };

describe('statusLabel / priorityLabel', () => {
  it('maps known values and falls back to the raw value', () => {
    expect(statusLabel('in_progress')).toBe('In progress');
    expect(statusLabel(undefined)).toBe('Open');
    expect(statusLabel('weird')).toBe('weird');
    expect(priorityLabel('urgent')).toBe('Urgent');
    expect(priorityLabel(undefined)).toBe('Normal');
  });
});

describe('buildWorkRow', () => {
  it('shapes a task row with labels, identity badge and capabilities', () => {
    const row = buildWorkRow(
      { id: 't1', title: 'Fix it', status: 'blocked', priority: 'high' },
      member,
      'Acme',
    );
    expect(row.label).toBe('Fix it');
    expect(row.statusLabel).toBe('Blocked');
    expect(row.priorityLabel).toBe('High');
    expect(row.identityBadge).toBe('Acme');
    expect(row.isDeleted).toBe(false);
    expect(row.canRestore).toBe(false);
    expect(row.canPurge).toBe(false);
  });

  it('falls back to the name then the id for the label', () => {
    expect(buildWorkRow({ id: 'p1', name: 'Project' }, member).label).toBe('Project');
    expect(buildWorkRow({ id: 'x1' }, member).label).toBe('x1');
  });
});

describe('buildTrashView', () => {
  it('lists only deleted rows and reports the caller capabilities', () => {
    const rows = [
      { id: 'a', title: 'A', deletedAt: new Date(), createdByUserId: 'u1' },
      { id: 'b', title: 'B', deletedAt: new Date(), createdByUserId: 'other' },
      { id: 'c', title: 'C' },
    ];
    const memberView = buildTrashView(rows, member);
    expect(memberView.items.map((r) => r.id)).toEqual(['a', 'b']);
    expect(memberView.summary).toEqual({ total: 2, restorable: 1, purgeable: 0 });

    const adminView = buildTrashView(rows, admin);
    expect(adminView.summary).toEqual({ total: 2, restorable: 2, purgeable: 2 });
  });
});
