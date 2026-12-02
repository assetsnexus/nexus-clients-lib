import { describe, expect, it, vi } from 'vitest';
import {
  APPROVAL_COMMANDS,
  createApprovalsClient,
  isVerificationComplete,
  needsProof,
  normalizeAiApproval,
  normalizeAiApprovals,
  normalizeAuthMethods,
  normalizeCommandGrants,
  normalizePendingElevations,
  requiredVerification,
} from './index.js';

describe('normalizePendingElevations', () => {
  it('projects items and drops malformed rows', () => {
    const rows = normalizePendingElevations({
      items: [
        {
          elevationId: 'e1',
          conversationId: 'c1',
          virtualEmployeeId: 've1',
          packs: ['crm'],
          commandNames: ['anx.crm.lead.create'],
          status: 'pending',
        },
        { conversationId: 'no-id' },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ elevationId: 'e1', packs: ['crm'] });
  });

  it('accepts an already-unwrapped array', () => {
    expect(normalizePendingElevations([{ _id: 'e2' }])[0].elevationId).toBe('e2');
  });
});

describe('normalizeCommandGrants', () => {
  it('keeps the resource ref and revocation flag', () => {
    const rows = normalizeCommandGrants([
      {
        grantId: 'g1',
        virtualEmployeeId: 've1',
        pack: 'crm',
        commandNames: ['anx.crm.lead.update'],
        resourceRef: { type: 'lead', id: 'l1' },
        allowedChatModes: ['agent'],
        revoked: false,
      },
    ]);
    expect(rows[0]).toMatchObject({
      grantId: 'g1',
      resourceRef: { type: 'lead', id: 'l1' },
      revoked: false,
    });
  });
});

describe('normalizeAiApproval', () => {
  const raw = {
    approvalId: 'a1',
    virtualEmployeeId: 've1',
    conversationId: 'c1',
    commandName: 'contact_reach',
    status: 'pending',
    approvalType: '2fa',
    requiredApprovals: 1,
    approvers: [
      { userId: 'u1', status: 'pending', verificationType: 'knowledge' },
      { userId: 'u2', status: 'pending', verificationType: 'acknowledge' },
    ],
    gateKind: 'first_contact',
    preview: 'Hello',
  };

  it('uses the caller approver row for the verification type', () => {
    const row = normalizeAiApproval(raw, 'u1');
    expect(row?.myVerificationType).toBe('knowledge');
    expect(row?.canDecide).toBe(true);
    expect(requiredVerification(row!)).toBe('knowledge');
  });

  it('falls back to the request approval type when the caller has no row', () => {
    const row = normalizeAiApproval(raw, 'u9');
    expect(row?.myVerificationType).toBeNull();
    expect(row?.canDecide).toBe(false);
    expect(requiredVerification(row!)).toBe('2fa');
  });

  it('counts approvals and normalizes the gate kind', () => {
    const row = normalizeAiApproval(
      { ...raw, approvers: [{ userId: 'u1', status: 'approved', verificationType: 'acknowledge' }] },
      'u1',
    );
    expect(row?.approvedCount).toBe(1);
    expect(row?.gateKind).toBe('first_contact');
  });

  it('drops rows without an id and normalizes a list', () => {
    expect(normalizeAiApprovals([{ commandName: 'x' }], 'u1')).toEqual([]);
    expect(normalizeAiApprovals({ items: [raw] }, 'u1')).toHaveLength(1);
  });
});

describe('verification helpers', () => {
  it('needsProof only for knowledge/2fa', () => {
    expect(needsProof('acknowledge')).toBe(false);
    expect(needsProof('knowledge')).toBe(true);
    expect(needsProof('2fa')).toBe(true);
  });

  it('isVerificationComplete checks the required input', () => {
    expect(isVerificationComplete('acknowledge', null)).toBe(true);
    expect(isVerificationComplete('knowledge', { password: '  ' })).toBe(false);
    expect(isVerificationComplete('knowledge', { password: 'secret' })).toBe(true);
    expect(isVerificationComplete('2fa', { twoFactorCode: '' })).toBe(false);
    expect(isVerificationComplete('2fa', { twoFactorCode: '123456' })).toBe(true);
  });
});

describe('normalizeAuthMethods', () => {
  it('accepts an array or { methods }', () => {
    expect(normalizeAuthMethods([{ id: 'totp', label: 'Authenticator' }])).toEqual([
      { id: 'totp', label: 'Authenticator', kind: null },
    ]);
    expect(normalizeAuthMethods({ methods: [{ type: 'sms' }] })[0].id).toBe('sms');
  });
});

describe('createApprovalsClient', () => {
  function fakeCommand() {
    const calls: Array<{ name: string; payload: unknown }> = [];
    const command = vi.fn(async (name: string, payload?: unknown) => {
      calls.push({ name, payload });
      if (name === APPROVAL_COMMANDS.ELEVATIONS_LIST_PENDING) return { items: [{ elevationId: 'e1' }] };
      if (name === APPROVAL_COMMANDS.APPROVALS_LIST) {
        return [{ approvalId: 'a1', approvers: [{ userId: 'u1', status: 'pending', verificationType: '2fa' }] }];
      }
      if (name === APPROVAL_COMMANDS.GRANTS_LIST) return [{ grantId: 'g1' }];
      if (name === APPROVAL_COMMANDS.AUTH_METHODS_LIST) return [{ id: 'totp' }];
      return { ok: true };
    });
    return { command, calls };
  }

  it('lists all three rails and scopes grants to the org', async () => {
    const { command, calls } = fakeCommand();
    const client = createApprovalsClient({ command, userId: 'u1' });
    const snapshot = await client.list({ orgId: 'o1' });
    expect(snapshot.elevations).toHaveLength(1);
    expect(snapshot.approvals).toHaveLength(1);
    expect(snapshot.grants).toHaveLength(1);
    expect(calls.find((c) => c.name === APPROVAL_COMMANDS.GRANTS_LIST)?.payload).toEqual({ orgId: 'o1' });
  });

  it('skips grants when no org is given', async () => {
    const { command, calls } = fakeCommand();
    const client = createApprovalsClient({ command, userId: 'u1' });
    const snapshot = await client.list();
    expect(snapshot.grants).toEqual([]);
    expect(calls.some((c) => c.name === APPROVAL_COMMANDS.GRANTS_LIST)).toBe(false);
  });

  it('passes the verification proof to approve', async () => {
    const { command, calls } = fakeCommand();
    const client = createApprovalsClient({ command, userId: 'u1' });
    await client.approveApproval('a1', { verificationType: '2fa', twoFactorCode: '123456', twoFactorMethod: 'totp' });
    expect(calls.find((c) => c.name === APPROVAL_COMMANDS.APPROVALS_APPROVE)?.payload).toEqual({
      approvalId: 'a1',
      verificationType: '2fa',
      twoFactorCode: '123456',
      twoFactorMethod: 'totp',
    });
  });

  it('omits empty proof fields', async () => {
    const { command, calls } = fakeCommand();
    const client = createApprovalsClient({ command, userId: 'u1' });
    await client.approveApproval('a1', { verificationType: 'acknowledge', password: '' });
    expect(calls.find((c) => c.name === APPROVAL_COMMANDS.APPROVALS_APPROVE)?.payload).toEqual({
      approvalId: 'a1',
      verificationType: 'acknowledge',
    });
  });

  it('rejects with a trimmed comment and revokes grants', async () => {
    const { command, calls } = fakeCommand();
    const client = createApprovalsClient({ command, userId: 'u1' });
    await client.rejectApproval('a1', '  not now  ');
    await client.revokeGrant('g1');
    expect(calls.find((c) => c.name === APPROVAL_COMMANDS.APPROVALS_REJECT)?.payload).toEqual({
      approvalId: 'a1',
      comment: 'not now',
    });
    expect(calls.find((c) => c.name === APPROVAL_COMMANDS.GRANTS_REVOKE)?.payload).toEqual({ grantId: 'g1' });
  });

  it('lists auth methods through the security-auth rail', async () => {
    const { command } = fakeCommand();
    const client = createApprovalsClient({ command, userId: 'u1' });
    expect(await client.listAuthMethods()).toEqual([{ id: 'totp', label: 'totp', kind: null }]);
  });
});
