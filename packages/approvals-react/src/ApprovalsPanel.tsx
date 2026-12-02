/**
 * Reusable approvals surface for Nexus clients.
 *
 * Renders the three rails the region exposes — pending AI action approvals,
 * conversation elevations, and permanent command grants — with in-place
 * decisions. When an approval needs a password or a 2FA code, the panel opens a
 * small prompt and passes the proof to the same `anx.ai-agents.approvals.approve`
 * command (the region verifies it; this package never invents a second rail).
 *
 * The region is the authority: a public SDK consumer only sees/decides the
 * requests it is allowed to (its own OAuth app / agent requests). The panel just
 * calls the commands and renders what comes back.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  isVerificationComplete,
  needsProof,
  requiredVerification,
  type AiApproval,
  type ApprovalsClient,
  type ApprovalsSnapshot,
  type ApprovalVerification,
  type AuthMethod,
  type CommandGrant,
  type PendingElevation,
} from '@nexus/approvals-core';

export interface ApprovalsLabels {
  title: string;
  refresh: string;
  loading: string;
  error: string;
  empty: string;
  approvalsTitle: string;
  approvalsEmpty: string;
  elevationsTitle: string;
  elevationsEmpty: string;
  grantsTitle: string;
  grantsEmpty: string;
  approve: string;
  reject: string;
  revoke: string;
  reviewInPortal: string;
  cancel: string;
  confirm: string;
  passwordLabel: string;
  codeLabel: string;
  methodLabel: string;
  verificationTitle: string;
  verificationHint: string;
  rejectTitle: string;
  rejectHint: string;
  approved: string;
  rejected: string;
  revoked: string;
  actionFailed: string;
  requiredApprovals: (approved: number, required: number) => string;
}

const DEFAULT_LABELS: ApprovalsLabels = {
  title: 'Approvals',
  refresh: 'Refresh',
  loading: 'Loading…',
  error: 'Could not load approvals.',
  empty: 'Nothing needs your decision.',
  approvalsTitle: 'Pending approvals',
  approvalsEmpty: 'No pending AI approvals.',
  elevationsTitle: 'Permission requests',
  elevationsEmpty: 'No pending permission requests.',
  grantsTitle: 'Permanent grants',
  grantsEmpty: 'No permanent grants.',
  approve: 'Approve',
  reject: 'Reject',
  revoke: 'Revoke',
  reviewInPortal: 'Review in portal',
  cancel: 'Cancel',
  confirm: 'Confirm',
  passwordLabel: 'Password',
  codeLabel: '2FA code',
  methodLabel: 'Method',
  verificationTitle: 'Verify to approve',
  verificationHint: 'This approval needs a stronger proof before it counts.',
  rejectTitle: 'Reject request',
  rejectHint: 'Optionally tell the agent what to change.',
  approved: 'Approved.',
  rejected: 'Rejected.',
  revoked: 'Revoked.',
  actionFailed: 'The action could not be completed.',
  requiredApprovals: (approved, required) => `${approved} of ${required} approvals`,
};

export interface ApprovalsPanelProps {
  client: ApprovalsClient;
  userId?: string | null;
  orgId?: string | null;
  portalUrl?: string | null;
  /** Open a URL (portal review link). Defaults to `window.open`. */
  onOpenUrl?: (url: string) => void;
  labels?: Partial<ApprovalsLabels>;
  /** Called after a successful decision so a host can refresh a badge. */
  onChanged?: () => void;
}

type Prompt =
  | { kind: 'verify'; approval: AiApproval; verification: ApprovalVerification }
  | { kind: 'reject'; approval: AiApproval }
  | null;

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return typeof error === 'string' ? error : '';
}

function formatWhen(value: string | null): string {
  if (!value) return '';
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(time);
}

function approvalHeadline(approval: AiApproval): string {
  if (approval.preview) return approval.preview;
  return approval.commandName;
}

function elevationHeadline(elevation: PendingElevation): string {
  return elevation.commandNames[0] || (elevation.packs[0] ? `pack:${elevation.packs[0]}` : 'Command approval');
}

function grantHeadline(grant: CommandGrant): string {
  const parts: string[] = [];
  if (grant.pack) parts.push(grant.pack);
  if (grant.commandNames.length) parts.push(grant.commandNames.join(', '));
  if (grant.resourceRef) parts.push(`${grant.resourceRef.type}:${grant.resourceRef.id}`);
  return parts.join(' · ') || 'Permanent grant';
}

export function ApprovalsPanel({
  client,
  userId,
  orgId,
  portalUrl,
  onOpenUrl,
  labels,
  onChanged,
}: ApprovalsPanelProps) {
  const text = useMemo<ApprovalsLabels>(() => ({ ...DEFAULT_LABELS, ...(labels ?? {}) }), [labels]);
  const [snapshot, setSnapshot] = useState<ApprovalsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [method, setMethod] = useState('');
  const [methods, setMethods] = useState<AuthMethod[]>([]);
  const [rejectComment, setRejectComment] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const next = await client.list({ userId, orgId });
      setSnapshot(next);
    } catch (e) {
      setError(errorMessage(e) || text.error);
    } finally {
      setLoading(false);
    }
  }, [client, userId, orgId, text.error]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (id: string, action: () => Promise<unknown>, success: string) => {
      setBusyId(id);
      setError(null);
      setNotice(null);
      try {
        await action();
        setNotice(success);
        setPrompt(null);
        setPassword('');
        setCode('');
        setRejectComment('');
        await load();
        onChanged?.();
      } catch (e) {
        setError(errorMessage(e) || text.actionFailed);
      } finally {
        setBusyId(null);
      }
    },
    [load, onChanged, text.actionFailed],
  );

  const startApprove = useCallback(
    async (approval: AiApproval) => {
      const verification = requiredVerification(approval);
      if (!needsProof(verification)) {
        await run(approval.approvalId, () => client.approveApproval(approval.approvalId, { verificationType: verification }), text.approved);
        return;
      }
      setPrompt({ kind: 'verify', approval, verification });
      setPassword('');
      setCode('');
      setMethod('');
      if (verification === '2fa') {
        try {
          const list = await client.listAuthMethods();
          setMethods(list);
          setMethod(list[0]?.id ?? '');
        } catch {
          setMethods([]);
        }
      }
    },
    [client, run, text.approved],
  );

  const submitVerification = useCallback(async () => {
    if (!prompt || prompt.kind !== 'verify') return;
    const { approval, verification } = prompt;
    if (!isVerificationComplete(verification, { password, twoFactorCode: code })) return;
    await run(
      approval.approvalId,
      () =>
        client.approveApproval(approval.approvalId, {
          verificationType: verification,
          ...(verification === 'knowledge' ? { password } : {}),
          ...(verification === '2fa'
            ? { twoFactorCode: code, ...(method ? { twoFactorMethod: method } : {}) }
            : {}),
        }),
      text.approved,
    );
  }, [client, prompt, password, code, method, run, text.approved]);

  const submitReject = useCallback(async () => {
    if (!prompt || prompt.kind !== 'reject') return;
    await run(
      prompt.approval.approvalId,
      () => client.rejectApproval(prompt.approval.approvalId, rejectComment),
      text.rejected,
    );
  }, [client, prompt, rejectComment, run, text.rejected]);

  const openPortal = useCallback(() => {
    if (!portalUrl) return;
    const url = `${portalUrl.replace(/\/+$/, '')}/user/ai-employees/approvals`;
    if (onOpenUrl) onOpenUrl(url);
    else if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
  }, [portalUrl, onOpenUrl]);

  const approvals = snapshot?.approvals ?? [];
  const elevations = snapshot?.elevations ?? [];
  const grants = snapshot?.grants ?? [];
  const nothing = !loading && approvals.length === 0 && elevations.length === 0 && grants.length === 0;

  return (
    <div className="nexus-approvals">
      <div className="nexus-approvals__toolbar">
        <h2 className="nexus-approvals__title">{text.title}</h2>
        <span className="nexus-approvals__spacer" />
        <button type="button" className="nexus-approvals__btn" onClick={() => void load()}>
          {text.refresh}
        </button>
      </div>

      {error ? <p className="nexus-approvals__error">{error}</p> : null}
      {notice ? <p className="nexus-approvals__notice">{notice}</p> : null}

      {loading ? (
        <p className="nexus-approvals__muted">{text.loading}</p>
      ) : nothing ? (
        <p className="nexus-approvals__muted">{text.empty}</p>
      ) : (
        <>
          {approvals.length ? (
            <section className="nexus-approvals__section">
              <h3 className="nexus-approvals__section-title">{text.approvalsTitle}</h3>
              {approvals.map((approval) => {
                const verification = requiredVerification(approval);
                return (
                  <article key={approval.approvalId} className="nexus-approvals__card">
                    <strong className="nexus-approvals__headline">{approvalHeadline(approval)}</strong>
                    <div className="nexus-approvals__meta">
                      <span>{approval.commandName}</span>
                      {approval.virtualEmployeeId ? <span>agent: {approval.virtualEmployeeId}</span> : null}
                      {approval.channel ? <span>{approval.channel}</span> : null}
                      <span>{text.requiredApprovals(approval.approvedCount, approval.requiredApprovals)}</span>
                      {verification !== 'acknowledge' ? (
                        <span className="nexus-approvals__proof">{verification === '2fa' ? '2FA' : 'password'}</span>
                      ) : null}
                      {approval.createdAt ? <span>{formatWhen(approval.createdAt)}</span> : null}
                    </div>
                    {approval.context ? <p className="nexus-approvals__muted">{approval.context}</p> : null}
                    <div className="nexus-approvals__actions">
                      <button
                        type="button"
                        className="nexus-approvals__btn nexus-approvals__btn--primary"
                        disabled={busyId === approval.approvalId}
                        onClick={() => void startApprove(approval)}
                      >
                        {text.approve}
                      </button>
                      <button
                        type="button"
                        className="nexus-approvals__btn nexus-approvals__btn--danger"
                        disabled={busyId === approval.approvalId}
                        onClick={() => {
                          setPrompt({ kind: 'reject', approval });
                          setRejectComment('');
                        }}
                      >
                        {text.reject}
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>
          ) : null}

          {elevations.length ? (
            <section className="nexus-approvals__section">
              <h3 className="nexus-approvals__section-title">{text.elevationsTitle}</h3>
              {elevations.map((elevation) => (
                <article key={elevation.elevationId} className="nexus-approvals__card">
                  <strong className="nexus-approvals__headline">{elevationHeadline(elevation)}</strong>
                  <div className="nexus-approvals__meta">
                    {elevation.virtualEmployeeId ? <span>agent: {elevation.virtualEmployeeId}</span> : null}
                    {elevation.conversationId ? <span>conversation: {elevation.conversationId}</span> : null}
                    {elevation.packs.length ? <span>pack: {elevation.packs.join(', ')}</span> : null}
                    {elevation.expiresAt ? <span>expires: {formatWhen(elevation.expiresAt)}</span> : null}
                  </div>
                  {elevation.reason ? <p className="nexus-approvals__muted">{elevation.reason}</p> : null}
                  <div className="nexus-approvals__actions">
                    <button
                      type="button"
                      className="nexus-approvals__btn nexus-approvals__btn--primary"
                      disabled={busyId === elevation.elevationId}
                      onClick={() =>
                        void run(elevation.elevationId, () => client.approveElevation(elevation.elevationId), text.approved)
                      }
                    >
                      {text.approve}
                    </button>
                    <button
                      type="button"
                      className="nexus-approvals__btn nexus-approvals__btn--danger"
                      disabled={busyId === elevation.elevationId}
                      onClick={() =>
                        void run(elevation.elevationId, () => client.revokeElevation(elevation.elevationId), text.rejected)
                      }
                    >
                      {text.reject}
                    </button>
                  </div>
                </article>
              ))}
            </section>
          ) : null}

          {grants.length ? (
            <section className="nexus-approvals__section">
              <h3 className="nexus-approvals__section-title">{text.grantsTitle}</h3>
              {grants.map((grant) => (
                <article key={grant.grantId} className="nexus-approvals__card nexus-approvals__card--grant">
                  <strong className="nexus-approvals__headline">{grantHeadline(grant)}</strong>
                  <div className="nexus-approvals__meta">
                    {grant.virtualEmployeeId ? <span>agent: {grant.virtualEmployeeId}</span> : null}
                    {grant.allowedChatModes.length ? <span>{grant.allowedChatModes.join(', ')}</span> : null}
                    {grant.createdAt ? <span>{formatWhen(grant.createdAt)}</span> : null}
                  </div>
                  <div className="nexus-approvals__actions">
                    <button
                      type="button"
                      className="nexus-approvals__btn nexus-approvals__btn--danger"
                      disabled={busyId === grant.grantId}
                      onClick={() => void run(grant.grantId, () => client.revokeGrant(grant.grantId), text.revoked)}
                    >
                      {text.revoke}
                    </button>
                    {portalUrl ? (
                      <button type="button" className="nexus-approvals__btn" onClick={openPortal}>
                        {text.reviewInPortal}
                      </button>
                    ) : null}
                  </div>
                </article>
              ))}
            </section>
          ) : null}
        </>
      )}

      {prompt ? (
        <div className="nexus-approvals__overlay" role="dialog" aria-modal="true">
          <div className="nexus-approvals__dialog">
            {prompt.kind === 'verify' ? (
              <>
                <h3 className="nexus-approvals__dialog-title">{text.verificationTitle}</h3>
                <p className="nexus-approvals__muted">{text.verificationHint}</p>
                {prompt.verification === 'knowledge' ? (
                  <label className="nexus-approvals__field">
                    <span>{text.passwordLabel}</span>
                    <input
                      type="password"
                      value={password}
                      autoFocus
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                ) : (
                  <>
                    <label className="nexus-approvals__field">
                      <span>{text.codeLabel}</span>
                      <input
                        inputMode="numeric"
                        value={code}
                        autoFocus
                        onChange={(e) => setCode(e.target.value)}
                      />
                    </label>
                    {methods.length > 1 ? (
                      <label className="nexus-approvals__field">
                        <span>{text.methodLabel}</span>
                        <select value={method} onChange={(e) => setMethod(e.target.value)}>
                          {methods.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </>
                )}
                <div className="nexus-approvals__actions">
                  <button type="button" className="nexus-approvals__btn" onClick={() => setPrompt(null)}>
                    {text.cancel}
                  </button>
                  <button
                    type="button"
                    className="nexus-approvals__btn nexus-approvals__btn--primary"
                    disabled={
                      busyId === prompt.approval.approvalId ||
                      !isVerificationComplete(prompt.verification, { password, twoFactorCode: code })
                    }
                    onClick={() => void submitVerification()}
                  >
                    {text.confirm}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="nexus-approvals__dialog-title">{text.rejectTitle}</h3>
                <p className="nexus-approvals__muted">{text.rejectHint}</p>
                <label className="nexus-approvals__field">
                  <textarea
                    value={rejectComment}
                    autoFocus
                    rows={3}
                    onChange={(e) => setRejectComment(e.target.value)}
                  />
                </label>
                <div className="nexus-approvals__actions">
                  <button type="button" className="nexus-approvals__btn" onClick={() => setPrompt(null)}>
                    {text.cancel}
                  </button>
                  <button
                    type="button"
                    className="nexus-approvals__btn nexus-approvals__btn--danger"
                    disabled={busyId === prompt.approval.approvalId}
                    onClick={() => void submitReject()}
                  >
                    {text.reject}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default ApprovalsPanel;
