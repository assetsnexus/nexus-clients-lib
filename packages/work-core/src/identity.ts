/**
 * Identity-aware work helpers.
 *
 * A work surface is used by three kinds of caller: an individual (personal
 * scope), an org member, and an org admin. The backend is the authority; these
 * helpers let the UI show the right affordances without guessing.
 */

export type WorkIdentityKind = 'individual' | 'org_member' | 'org_admin';

export interface WorkActor {
  userId?: string;
  orgId?: string;
  /** True when the caller holds an org-admin role (or owns the org). */
  isOrgAdmin?: boolean;
  /** True when the caller owns the personal scope. */
  isOwner?: boolean;
}

export function identityKind(actor: WorkActor): WorkIdentityKind {
  if (!actor.orgId) return 'individual';
  return actor.isOrgAdmin === true ? 'org_admin' : 'org_member';
}

/** Admins and owners may manage (purge, share, assign) any row in scope. */
export function canManage(actor: WorkActor): boolean {
  return actor.isOrgAdmin === true || actor.isOwner === true;
}

/** A short label for the identity badge (never a raw id). */
export function identityLabel(actor: WorkActor, orgName?: string): string {
  const kind = identityKind(actor);
  if (kind === 'individual') return 'Private';
  return orgName?.trim() || 'Organisation';
}
