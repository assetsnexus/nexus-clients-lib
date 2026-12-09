import { describe, expect, it } from 'vitest';
import { canPurge, canRestore, isDeleted, trashSummary } from './soft-delete';

const admin = { userId: 'admin', orgId: 'o1', isOrgAdmin: true };
const member = { userId: 'u1', orgId: 'o1' };

describe('isDeleted', () => {
  it('detects a soft-deleted row', () => {
    expect(isDeleted({ deletedAt: new Date() })).toBe(true);
    expect(isDeleted({ deletedAt: null })).toBe(false);
    expect(isDeleted({})).toBe(false);
  });
});

describe('canRestore', () => {
  it('allows an admin for any trashed row', () => {
    expect(canRestore({ deletedAt: new Date(), createdByUserId: 'other' }, admin)).toBe(true);
  });

  it('allows the author or assignee, but not an unrelated member', () => {
    expect(canRestore({ deletedAt: new Date(), createdByUserId: 'u1' }, member)).toBe(true);
    expect(canRestore({ deletedAt: new Date(), assignedUserId: 'u1' }, member)).toBe(true);
    expect(canRestore({ deletedAt: new Date(), createdByUserId: 'other' }, member)).toBe(false);
  });

  it('refuses a live row', () => {
    expect(canRestore({}, admin)).toBe(false);
  });
});

describe('canPurge', () => {
  it('is admin-only and only for a trashed row', () => {
    expect(canPurge({ deletedAt: new Date() }, admin)).toBe(true);
    expect(canPurge({ deletedAt: new Date() }, member)).toBe(false);
    expect(canPurge({}, admin)).toBe(false);
  });
});

describe('trashSummary', () => {
  it('counts deleted, restorable and purgeable rows', () => {
    const rows = [
      { deletedAt: new Date(), createdByUserId: 'u1' },
      { deletedAt: new Date(), createdByUserId: 'other' },
      { createdByUserId: 'u1' },
    ];
    expect(trashSummary(rows, member)).toEqual({ total: 2, restorable: 1, purgeable: 0 });
    expect(trashSummary(rows, admin)).toEqual({ total: 2, restorable: 2, purgeable: 2 });
  });
});
