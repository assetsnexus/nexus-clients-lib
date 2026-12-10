/**
 * Share-target helpers.
 *
 * A share grants a target (org/user/team/agent/asset-agent) access to one work
 * object. When `target.regionId` is set the target lives on another region
 * (federation) and the share stays pending until that region accepts it.
 */

export type WorkShareTargetKind = 'org' | 'user' | 'team' | 'agent' | 'asset_agent';

export interface ShareTargetLike {
  kind: WorkShareTargetKind;
  /** Region that owns the target. Absent = this region. */
  regionId?: string;
  orgId?: string;
  userId?: string;
  teamId?: string;
  aiEmployeeId?: string;
  assetId?: string;
  assetAgentKey?: string;
}

export interface ShareLike {
  target?: ShareTargetLike;
  acceptedAt?: Date | string | null;
}

/** True when the share targets an identity on another region (federation). */
export function isFederatedShare(share: ShareLike | null | undefined): boolean {
  return Boolean(share?.target?.regionId);
}

/** True when a federated share has not yet been accepted by the target region. */
export function isPendingFederation(share: ShareLike | null | undefined): boolean {
  return isFederatedShare(share) && !share?.acceptedAt;
}

/**
 * Short, human label for a share target. Never renders a raw uuid: an
 * org/user/team/agent target shows its id only as a last resort, and a federated
 * target names the region.
 */
export function shareTargetLabel(share: ShareLike | null | undefined): string {
  const t = share?.target || ({} as ShareTargetLike);
  const kind = t.kind || 'target';
  const id =
    t.orgId || t.userId || t.teamId || t.aiEmployeeId || t.assetId || t.assetAgentKey || '';
  const base = id ? `${kind} ${id}` : kind;
  return isFederatedShare(share) ? `${base} · region ${t.regionId}` : base;
}

/** Badge text for a share, or null when it is a plain local share. */
export function federationBadge(share: ShareLike | null | undefined): string | null {
  if (!isFederatedShare(share)) return null;
  return isPendingFederation(share) ? 'Federated · pending' : 'Federated';
}

export interface ShareTargetOption {
  value: WorkShareTargetKind;
  label: string;
}

/** The target kinds offered in the share dialog. */
export function shareTargetOptions(): ShareTargetOption[] {
  return [
    { value: 'org', label: 'Organisation' },
    { value: 'user', label: 'User' },
    { value: 'team', label: 'Team' },
    { value: 'agent', label: 'Agent' },
    { value: 'asset_agent', label: 'Asset agent' },
  ];
}
