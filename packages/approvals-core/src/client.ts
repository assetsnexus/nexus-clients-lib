import {
  normalizeAiApprovals,
  normalizeAuthMethods,
  normalizeCommandGrants,
  normalizePendingElevations,
} from './normalize.js';
import type {
  ApprovalCommandClient,
  ApprovalVerificationInput,
  ApprovalsSnapshot,
  AuthMethod,
} from './types.js';

/** Region command names this client uses. Exported so a host can allowlist them. */
export const APPROVAL_COMMANDS = {
  ELEVATIONS_LIST_PENDING: 'anx.ai-agents.elevations.list-pending',
  ELEVATIONS_APPROVE: 'anx.ai-agents.elevations.approve',
  ELEVATIONS_REVOKE: 'anx.ai-agents.elevations.revoke',
  APPROVALS_LIST: 'anx.ai-agents.approvals.list',
  APPROVALS_APPROVE: 'anx.ai-agents.approvals.approve',
  APPROVALS_REJECT: 'anx.ai-agents.approvals.reject',
  GRANTS_LIST: 'anx.ai-agents.command-grants.list',
  GRANTS_REVOKE: 'anx.ai-agents.command-grants.revoke',
  AUTH_METHODS_LIST: 'anx.security.auth.list-methods',
} as const;

export interface ListApprovalsInput {
  /** The caller's user id, used to find their own approver row. */
  userId?: string | null;
  /** Org scope for permanent grants. Grants are org-scoped; omit to skip them. */
  orgId?: string | null;
  /** Set false to skip the grants rail entirely. */
  includeGrants?: boolean;
  /** Max rows per rail (default 100). */
  limit?: number;
}

export interface ApprovalsClient {
  /** Load pending elevations, AI approvals and (optionally) permanent grants. */
  list(input?: ListApprovalsInput): Promise<ApprovalsSnapshot>;
  approveElevation(elevationId: string): Promise<unknown>;
  revokeElevation(elevationId: string): Promise<unknown>;
  /** Approve an AI action request, passing the required proof when needed. */
  approveApproval(approvalId: string, verification?: ApprovalVerificationInput): Promise<unknown>;
  rejectApproval(approvalId: string, comment?: string): Promise<unknown>;
  revokeGrant(grantId: string): Promise<unknown>;
  /** The caller's available 2FA methods (reuses the security-auth rail). */
  listAuthMethods(): Promise<AuthMethod[]>;
}

export function createApprovalsClient(input: {
  command: ApprovalCommandClient['command'];
  /** Default caller id; a per-call `userId` overrides it. */
  userId?: string | null;
}): ApprovalsClient {
  const call = input.command;

  return {
    async list(options = {}) {
      const userId = options.userId ?? input.userId ?? null;
      const limit = options.limit ?? 100;
      const includeGrants = options.includeGrants !== false && Boolean(options.orgId);
      const [elevationsRaw, approvalsRaw, grantsRaw] = await Promise.all([
        call(APPROVAL_COMMANDS.ELEVATIONS_LIST_PENDING, { limit }),
        call(APPROVAL_COMMANDS.APPROVALS_LIST, { status: 'pending' }),
        includeGrants
          ? call(APPROVAL_COMMANDS.GRANTS_LIST, { orgId: options.orgId })
          : Promise.resolve([]),
      ]);
      return {
        elevations: normalizePendingElevations(elevationsRaw),
        approvals: normalizeAiApprovals(approvalsRaw, userId),
        grants: normalizeCommandGrants(grantsRaw),
      };
    },

    async approveElevation(elevationId) {
      return call(APPROVAL_COMMANDS.ELEVATIONS_APPROVE, { elevationId });
    },

    async revokeElevation(elevationId) {
      return call(APPROVAL_COMMANDS.ELEVATIONS_REVOKE, { elevationId });
    },

    async approveApproval(approvalId, verification) {
      return call(APPROVAL_COMMANDS.APPROVALS_APPROVE, {
        approvalId,
        ...(verification?.verificationType
          ? { verificationType: verification.verificationType }
          : {}),
        ...(verification?.password ? { password: verification.password } : {}),
        ...(verification?.twoFactorCode ? { twoFactorCode: verification.twoFactorCode } : {}),
        ...(verification?.twoFactorMethod ? { twoFactorMethod: verification.twoFactorMethod } : {}),
      });
    },

    async rejectApproval(approvalId, comment) {
      return call(APPROVAL_COMMANDS.APPROVALS_REJECT, {
        approvalId,
        ...(comment && comment.trim() ? { comment: comment.trim() } : {}),
      });
    },

    async revokeGrant(grantId) {
      return call(APPROVAL_COMMANDS.GRANTS_REVOKE, { grantId });
    },

    async listAuthMethods() {
      return normalizeAuthMethods(await call(APPROVAL_COMMANDS.AUTH_METHODS_LIST, {}));
    },
  };
}
