/**
 * Visibility helpers (client-side preview only; the backend is the authority).
 *
 * Mirrors the server rule: a personal row is visible only to its owner; an org
 * row is visible to org members, except `self`/`as_task` rows which are limited
 * to the author and assignee. Shared/public rows are visible once the server
 * has resolved the share.
 */
import type { WorkActor } from './identity';

export type WorkVisibility = 'self' | 'as_task' | 'org_internal' | 'shared_orgs' | 'public';

export interface VisibleRow {
  ownerScope?: 'personal' | 'org';
  userId?: string;
  orgId?: string;
  visibility?: WorkVisibility;
  createdByUserId?: string;
  assignedUserId?: string;
}

export function canSeeRow(row: VisibleRow, actor: WorkActor): boolean {
  if (row.ownerScope === 'personal') {
    // A personal row is never visible to a business org, even to its owner
    // while acting in that org.
    return !actor.orgId && !!actor.userId && row.userId === actor.userId;
  }
  if (row.orgId && actor.orgId && row.orgId === actor.orgId) {
    if (row.visibility === 'self' || row.visibility === 'as_task') {
      return (
        !!actor.userId &&
        (row.createdByUserId === actor.userId || row.assignedUserId === actor.userId)
      );
    }
    return true;
  }
  return row.visibility === 'shared_orgs' || row.visibility === 'public';
}
