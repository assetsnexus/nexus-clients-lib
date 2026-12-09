import { describe, expect, it } from 'vitest';
import { canSeeRow } from './visibility';

const owner = { userId: 'u1' };
const member = { userId: 'u1', orgId: 'o1' };
const otherMember = { userId: 'u2', orgId: 'o1' };

describe('canSeeRow', () => {
  it('personal rows are visible only to their owner', () => {
    const row = { ownerScope: 'personal' as const, userId: 'u1' };
    expect(canSeeRow(row, owner)).toBe(true);
    expect(canSeeRow(row, { userId: 'u2' })).toBe(false);
    expect(canSeeRow(row, member)).toBe(false);
  });

  it('org rows are visible to org members', () => {
    const row = { ownerScope: 'org' as const, orgId: 'o1', visibility: 'org_internal' as const };
    expect(canSeeRow(row, member)).toBe(true);
    expect(canSeeRow(row, otherMember)).toBe(true);
    expect(canSeeRow(row, { userId: 'u1', orgId: 'o2' })).toBe(false);
  });

  it('self/as_task rows are limited to the author and assignee', () => {
    const row = {
      ownerScope: 'org' as const,
      orgId: 'o1',
      visibility: 'self' as const,
      createdByUserId: 'u1',
    };
    expect(canSeeRow(row, member)).toBe(true);
    expect(canSeeRow(row, otherMember)).toBe(false);
  });

  it('shared/public rows are visible once the server resolved the share', () => {
    expect(canSeeRow({ visibility: 'shared_orgs' }, { userId: 'u1', orgId: 'o2' })).toBe(true);
    expect(canSeeRow({ visibility: 'public' }, { userId: 'u1' })).toBe(true);
  });
});
