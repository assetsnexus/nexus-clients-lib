export type {
  AiApproval,
  AiApprovalApprover,
  AiApprovalGateKind,
  AiApprovalStatus,
  ApprovalCommandClient,
  ApprovalVerification,
  ApprovalVerificationInput,
  ApprovalsSnapshot,
  AuthMethod,
  CommandGrant,
  CommandGrantResourceRef,
  ElevationStatus,
  PendingElevation,
} from './types.js';

export {
  normalizeAiApproval,
  normalizeAiApprovals,
  normalizeAuthMethods,
  normalizeCommandGrant,
  normalizeCommandGrants,
  normalizePendingElevation,
  normalizePendingElevations,
} from './normalize.js';

export { isVerificationComplete, needsProof, requiredVerification } from './verification.js';

export {
  APPROVAL_COMMANDS,
  createApprovalsClient,
  type ApprovalsClient,
  type ListApprovalsInput,
} from './client.js';
