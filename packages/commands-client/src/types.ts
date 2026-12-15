import type { DataAccessApprovalPrompt } from './data-access.js';
import type { PermissionElevationPrompt } from './permission-elevation.js';
import type { CommandCryptoBlock } from './crypto/types.js';

export type CommandEnvelope = {
  command: string;
  payload: Record<string, unknown>;
  requestId: string;
  traceId?: string;
  idempotencyKey?: string;
  identity?: Record<string, unknown>;
  responseExpected?: boolean;
  /** Catalog version of `command` the caller is speaking. Omitted when unset. */
  commandVersion?: number;
};

export type CommandResponse = {
  responseCode: number;
  responseObject?: any;
  /** Present when the response payload is encrypted; `responseObject` is then empty. */
  crypto?: CommandCryptoBlock;
  errorObjects?: Array<{
    code?: string;
    message?: string;
    details?: Record<string, any>;
  }>;
  message?: string;
  authRequestId?: string;
  requestId?: string;
};

export type RateLimitInfo = {
  limit?: number;
  remaining?: number;
  reset?: number;
  retryAfterSeconds?: number;
};

export type SendSuccess<T = unknown> = {
  ok: true;
  kind: 'ok';
  data: T;
  response: CommandResponse;
  requestId: string;
  traceId?: string;
  rateLimit?: RateLimitInfo;
};

export type ScaUiMetadata = {
  type?: 'password' | 'code' | 'biometric' | 'waiting' | 'automatic';
  instructions?: string;
  waitingMessage?: string;
  maskedChannel?: string;
  codeLength?: number;
  canResend?: boolean;
  authorizationText?: string;
  dynamicFields?: Array<{ label: string; value: string }>;
  dynamicFieldsHash?: string;
  contextLink?: { label: string; href: string; scope?: string };
};

export type LongRunningMode = 'poll' | 'push' | 'poll_push';

export type LongRunningTaskProgress = {
  percent?: number;
  step?: string;
  completed?: number;
  total?: number;
};

export type LongRunningTaskView = {
  taskId: string;
  command: string;
  status: string;
  mode: LongRunningMode;
  progress?: LongRunningTaskProgress;
  result?: Record<string, unknown>;
  error?: { code: string; message: string };
  cancelRequested?: boolean;
  channels?: string[];
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
  expiresAt: string;
  pollAfterMs?: number;
  jobId?: string;
  sessionId?: string;
};

export type SendAccepted<T = unknown> = {
  ok: true;
  kind: 'accepted';
  requestId: string;
  data: T;
  taskId?: string;
  jobId?: string;
  sessionId?: string;
  status?: string;
  mode?: LongRunningMode;
  statusCommand?: string;
  cancelCommand?: string;
  pollAfterMs?: number;
  expiresAt?: string;
  channels?: string[];
  progress?: LongRunningTaskProgress;
  response: CommandResponse;
  rateLimit?: RateLimitInfo;
};

export type WaitForTaskOptions = {
  pollAfterMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type SendScaRequired = {
  ok: false;
  kind: 'sca_required';
  requestId: string;
  authRequestId: string | null;
  authorizationText?: string;
  dynamicFields?: Record<string, unknown>;
  dynamicFieldsHash?: string;
  sentTo?: string;
  channelType?: string;
  authMethod?: string;
  uiMetadata?: ScaUiMetadata;
  error: { code?: string; message?: string };
  response: CommandResponse;
  rateLimit?: RateLimitInfo;
};

export type SendDataAccessRequired = {
  ok: false;
  kind: 'data_access_approval_required';
  requestId: string;
  dataAccessApproval: DataAccessApprovalPrompt;
  error: { code?: string; message?: string; details?: Record<string, any> };
  response?: CommandResponse;
  rateLimit?: RateLimitInfo;
};

export type SendPermissionElevationRequired = {
  ok: false;
  kind: 'permission_elevation_required';
  requestId: string;
  permissionElevation: PermissionElevationPrompt;
  error: { code?: string; message?: string; details?: Record<string, any> };
  response?: CommandResponse;
  rateLimit?: RateLimitInfo;
};

export type SendError = {
  ok: false;
  kind: 'error' | 'rate_limited';
  requestId: string;
  error: { code?: string; message?: string; details?: Record<string, any> };
  response?: CommandResponse;
  rateLimit?: RateLimitInfo;
};

export type SendResult<T = unknown> =
  | SendSuccess<T>
  | SendAccepted<T>
  | SendScaRequired
  | SendDataAccessRequired
  | SendPermissionElevationRequired
  | SendError;

/**
 * Multi-identity scope for a command.
 *
 * - `'active'` (default) — the caller's current identity only.
 * - `'all'` — the caller's private identity plus every active org membership;
 *   the region fans out one request internally and merges the results.
 * - `{ orgIds }` — only the named org memberships (plus private).
 *
 * The client never sends tokens for other identities; the region resolves the
 * caller's memberships from the authenticated user id and re-checks RBAC per
 * identity. Apps that only support individual login can ignore this.
 */
export type IdentityScope = 'active' | 'all' | { orgIds: string[] };

export type SendOptions = {
  requestId?: string;
  traceId?: string;
  idempotencyKey?: string;
  /** When false, skip auto idempotency key for non-read commands. Default true. */
  autoIdempotency?: boolean;
  responseExpected?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  identity?: Record<string, unknown>;
  /** Treat as read (no auto idempotency). Auto-detected from command suffix when omitted. */
  isRead?: boolean;
  /** When set, included on the command envelope as `commandVersion`. */
  commandVersion?: number;
  /** Multi-identity scope: merged into the payload as `identityScope`. */
  identityScope?: IdentityScope;
  /**
   * Extra command metadata. `metadata.routing` (`{ targetOrgId?, nodeSlug? }`)
   * tells the region to forward the command to the node that hosts the org.
   */
  metadata?: Record<string, unknown>;
  /** Seal this command's payload (overrides the client default). */
  crypto?: boolean;
  /** Internal: set after a single 401→refresh retry to prevent recursion. */
  _authRetried?: boolean;
  /** Internal: set after a single CRYPTO_KEY_UNKNOWN refresh retry. */
  _cryptoRetried?: boolean;
};

export function isLikelyReadCommand(command: string): boolean {
  return /\.(get|list|find|search|stats|summary|preview|meta|schema|info|usage|calls|history)(\.|$)/i.test(
    command,
  );
}
