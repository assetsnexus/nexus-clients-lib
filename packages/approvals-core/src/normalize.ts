import type {
  AiApproval,
  AiApprovalApprover,
  AiApprovalGateKind,
  AiApprovalStatus,
  ApprovalVerification,
  AuthMethod,
  CommandGrant,
  CommandGrantResourceRef,
  PendingElevation,
} from './types.js';

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
}

function isoOrNull(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  return null;
}

function listOf(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  const items = record(raw)?.items;
  return Array.isArray(items) ? items : [];
}

function verification(value: unknown): ApprovalVerification | null {
  return value === 'acknowledge' || value === 'knowledge' || value === '2fa' ? value : null;
}

/** Project one region elevation row; malformed rows resolve null. */
export function normalizePendingElevation(raw: unknown): PendingElevation | null {
  const rec = record(raw);
  if (!rec) return null;
  const elevationId = str(rec.elevationId) ?? str(rec._id);
  if (!elevationId) return null;
  return {
    elevationId,
    conversationId: str(rec.conversationId) ?? '',
    virtualEmployeeId: str(rec.virtualEmployeeId) ?? '',
    orgId: str(rec.orgId),
    packs: stringList(rec.packs),
    commandNames: stringList(rec.commandNames),
    status: str(rec.status) ?? 'pending',
    reason: str(rec.reason),
    createdAt: isoOrNull(rec.createdAt),
    expiresAt: isoOrNull(rec.expiresAt),
  };
}

/** Normalize a `list-pending` response (array, or `{ items }`). */
export function normalizePendingElevations(raw: unknown): PendingElevation[] {
  return listOf(raw)
    .map(normalizePendingElevation)
    .filter((row): row is PendingElevation => row !== null);
}

/** Project one region command-grant row; malformed rows resolve null. */
export function normalizeCommandGrant(raw: unknown): CommandGrant | null {
  const rec = record(raw);
  if (!rec) return null;
  const grantId = str(rec.grantId) ?? str(rec._id);
  if (!grantId) return null;
  const ref = record(rec.resourceRef);
  const refType = ref ? str(ref.type) : null;
  const refId = ref ? str(ref.id) : null;
  const resourceRef: CommandGrantResourceRef | null =
    refType && refId ? { type: refType, id: refId } : null;
  return {
    grantId,
    virtualEmployeeId: str(rec.virtualEmployeeId) ?? '',
    orgId: str(rec.orgId),
    pack: str(rec.pack),
    commandNames: stringList(rec.commandNames),
    resourceRef,
    allowedChatModes: stringList(rec.allowedChatModes),
    createdAt: isoOrNull(rec.createdAt),
    revoked: rec.revoked === true,
  };
}

/** Normalize a `command-grants.list` response (array, or `{ items }`). */
export function normalizeCommandGrants(raw: unknown): CommandGrant[] {
  return listOf(raw)
    .map(normalizeCommandGrant)
    .filter((row): row is CommandGrant => row !== null);
}

function normalizeApprover(raw: unknown): AiApprovalApprover | null {
  const rec = record(raw);
  if (!rec) return null;
  const status = str(rec.status);
  if (status !== 'pending' && status !== 'approved' && status !== 'rejected') return null;
  return {
    userId: str(rec.userId) ?? undefined,
    teamId: str(rec.teamId) ?? undefined,
    status,
    verificationType: verification(rec.verificationType) ?? 'acknowledge',
  };
}

const GATE_KINDS: readonly AiApprovalGateKind[] = [
  'first_contact',
  'new_conversation',
  'outbound_message',
  'tool_call',
  'supervisor_join',
  'conversation_access',
];

function gateKind(value: unknown): AiApprovalGateKind | null {
  return typeof value === 'string' && (GATE_KINDS as readonly string[]).includes(value)
    ? (value as AiApprovalGateKind)
    : null;
}

/**
 * Project one AI approval row. `userId` is the caller, used to find their own
 * approver row (which carries the verification type they must satisfy).
 */
export function normalizeAiApproval(raw: unknown, userId?: string | null): AiApproval | null {
  const rec = record(raw);
  if (!rec) return null;
  const approvalId = str(rec.approvalId) ?? str(rec._id);
  if (!approvalId) return null;
  const approvers = Array.isArray(rec.approvers)
    ? rec.approvers.map(normalizeApprover).filter((row): row is AiApprovalApprover => row !== null)
    : [];
  const mine = userId ? approvers.find((row) => row.userId === userId) : undefined;
  const status = str(rec.status);
  const normalizedStatus: AiApprovalStatus =
    status === 'approved' || status === 'rejected' || status === 'cancelled' || status === 'expired'
      ? status
      : 'pending';
  const params = record(rec.commandParameters);
  return {
    approvalId,
    orgId: str(rec.orgId),
    virtualEmployeeId: str(rec.virtualEmployeeId) ?? '',
    conversationId: str(rec.conversationId) ?? '',
    commandName: str(rec.commandName) ?? 'AI action',
    commandParameters: params ?? {},
    context: str(rec.context) ?? '',
    status: normalizedStatus,
    approvers,
    requiredApprovals: Number.isFinite(rec.requiredApprovals) ? Number(rec.requiredApprovals) : 1,
    approvedCount: approvers.filter((row) => row.status === 'approved').length,
    approvalType: verification(rec.approvalType) ?? 'acknowledge',
    gateKind: gateKind(rec.gateKind),
    contactKey: str(rec.contactKey),
    channel: str(rec.channel),
    preview: str(rec.preview),
    comment: str(rec.comment),
    createdAt: isoOrNull(rec.createdAt),
    expiresAt: isoOrNull(rec.expiresAt),
    myVerificationType: mine?.verificationType ?? null,
    canDecide: Boolean(mine),
  };
}

/** Normalize an `approvals.list` response (array, or `{ items }`). */
export function normalizeAiApprovals(raw: unknown, userId?: string | null): AiApproval[] {
  return listOf(raw)
    .map((row) => normalizeAiApproval(row, userId))
    .filter((row): row is AiApproval => row !== null);
}

/** Normalize `anx.security.auth.list-methods` (array, or `{ methods }`). */
export function normalizeAuthMethods(raw: unknown): AuthMethod[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(record(raw)?.methods)
      ? (record(raw)?.methods as unknown[])
      : [];
  const out: AuthMethod[] = [];
  for (const entry of list) {
    const rec = record(entry);
    if (!rec) continue;
    const id = str(rec.id) ?? str(rec.method) ?? str(rec.type);
    if (!id) continue;
    out.push({
      id,
      label: str(rec.label) ?? str(rec.name) ?? id,
      kind: str(rec.kind) ?? str(rec.type),
    });
  }
  return out;
}
