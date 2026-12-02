/**
 * Approvals contract — the three rails a Nexus client may decide on.
 *
 *  - **elevation** (`anx.ai-agents.elevations.*`): a conversation-scoped tool
 *    surface the agent asked to widen. Approve lets the agent continue; revoke
 *    cancels it.
 *  - **approval** (`anx.ai-agents.approvals.*`): an AI action request (contact
 *    reach, tool call, supervisor join, conversation access). The approver may
 *    need to prove acknowledge / password / 2FA before it counts.
 *  - **grant** (`anx.ai-agents.command-grants.*`): a permanent, not
 *    conversation-scoped grant. Revocable.
 *
 * The region enforces who may decide (owner/org admin, and for public SDK
 * consumers only requests issued by their own OAuth app or agent requests).
 * This package only shapes the calls and the verification decision.
 */

export type ApprovalVerification = 'acknowledge' | 'knowledge' | '2fa';

export type ElevationStatus =
  | 'pending'
  | 'active'
  | 'revoked'
  | 'expired'
  | 'denied'
  | 'consumed'
  | (string & {});

export interface PendingElevation {
  elevationId: string;
  conversationId: string;
  virtualEmployeeId: string;
  orgId: string | null;
  packs: string[];
  commandNames: string[];
  status: ElevationStatus;
  reason: string | null;
  createdAt: string | null;
  expiresAt: string | null;
}

export type CommandGrantResourceRef = { type: string; id: string };

export interface CommandGrant {
  grantId: string;
  virtualEmployeeId: string;
  orgId: string | null;
  pack: string | null;
  commandNames: string[];
  resourceRef: CommandGrantResourceRef | null;
  allowedChatModes: string[];
  createdAt: string | null;
  revoked: boolean;
}

export type AiApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';

export type AiApprovalGateKind =
  | 'first_contact'
  | 'new_conversation'
  | 'outbound_message'
  | 'tool_call'
  | 'supervisor_join'
  | 'conversation_access';

export interface AiApprovalApprover {
  userId?: string;
  teamId?: string;
  status: 'pending' | 'approved' | 'rejected';
  verificationType: ApprovalVerification;
}

export interface AiApproval {
  approvalId: string;
  orgId: string | null;
  virtualEmployeeId: string;
  conversationId: string;
  commandName: string;
  commandParameters: Record<string, unknown>;
  context: string;
  status: AiApprovalStatus;
  approvers: AiApprovalApprover[];
  requiredApprovals: number;
  approvedCount: number;
  approvalType: ApprovalVerification;
  gateKind: AiApprovalGateKind | null;
  contactKey: string | null;
  channel: string | null;
  preview: string | null;
  comment: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  /** The caller's own approver row verification type, when they are an approver. */
  myVerificationType: ApprovalVerification | null;
  /** True when the caller has an approver row on this request. */
  canDecide: boolean;
}

export interface ApprovalsSnapshot {
  elevations: PendingElevation[];
  approvals: AiApproval[];
  grants: CommandGrant[];
}

export interface ApprovalVerificationInput {
  verificationType?: ApprovalVerification;
  password?: string;
  twoFactorCode?: string;
  twoFactorMethod?: string;
}

export interface AuthMethod {
  id: string;
  label: string;
  kind: string | null;
}

/** The only thing a host has to provide: a way to call `anx.*` commands. */
export interface ApprovalCommandClient {
  command<T = unknown>(name: string, payload?: unknown): Promise<T>;
}
