import type { AiApproval, ApprovalVerification } from './types.js';

/**
 * The verification the caller must satisfy to approve this request.
 *
 * The caller's own approver row wins (a policy may require a stronger proof for
 * one approver than the request default), then the request-level `approvalType`.
 */
export function requiredVerification(approval: Pick<AiApproval, 'myVerificationType' | 'approvalType'>): ApprovalVerification {
  return approval.myVerificationType || approval.approvalType || 'acknowledge';
}

/** True when approving needs a password or a 2FA code before the call. */
export function needsProof(verification: ApprovalVerification): boolean {
  return verification === 'knowledge' || verification === '2fa';
}

/**
 * True when a verification input is complete enough to send. `acknowledge`
 * needs nothing; `knowledge` needs a password; `2fa` needs a code.
 */
export function isVerificationComplete(
  verification: ApprovalVerification,
  input: { password?: string; twoFactorCode?: string } | null | undefined,
): boolean {
  if (verification === 'acknowledge') return true;
  if (verification === 'knowledge') return Boolean(input?.password && input.password.trim());
  return Boolean(input?.twoFactorCode && input.twoFactorCode.trim());
}
