import { describe, expect, it } from 'vitest';
import { canManage, identityKind, identityLabel } from './identity';

describe('identityKind', () => {
  it('is individual without an org', () => {
    expect(identityKind({ userId: 'u1' })).toBe('individual');
  });

  it('is org_member with an org but no admin flag', () => {
    expect(identityKind({ userId: 'u1', orgId: 'o1' })).toBe('org_member');
  });

  it('is org_admin with the admin flag', () => {
    expect(identityKind({ userId: 'u1', orgId: 'o1', isOrgAdmin: true })).toBe('org_admin');
  });
});

describe('canManage', () => {
  it('is true for an org admin or an owner, false otherwise', () => {
    expect(canManage({ userId: 'u1', orgId: 'o1', isOrgAdmin: true })).toBe(true);
    expect(canManage({ userId: 'u1', isOwner: true })).toBe(true);
    expect(canManage({ userId: 'u1', orgId: 'o1' })).toBe(false);
  });
});

describe('identityLabel', () => {
  it('labels private and org identities without raw ids', () => {
    expect(identityLabel({ userId: 'u1' })).toBe('Private');
    expect(identityLabel({ userId: 'u1', orgId: 'o1' }, 'Acme')).toBe('Acme');
    expect(identityLabel({ userId: 'u1', orgId: 'o1' })).toBe('Organisation');
  });
});
