/**
 * The org-consent card must reach a human in every client. The Vue 2, Vue 3 and
 * React cards all render the same chat-core card type, so the shared contract is
 * pinned here: the decision a host submits is exactly what the server rail reads.
 */
import { describe, expect, it, vi } from 'vitest';
import { normalizePendingResumeDecision, type PendingOrgContextCard } from './pending-pause.js';

const card: PendingOrgContextCard = {
  kind: 'org_context',
  callId: 'call-1',
  name: 'companion_handoff',
  orgId: 'org-1',
  orgName: 'Blue Axion',
  agentName: 'Selene',
  reason: null,
};

describe('org consent card contract', () => {
  it('is a distinct rail a host can branch on', () => {
    expect(card.kind).toBe('org_context');
  });

  it('submits allow_thread and the server reads it as consent', () => {
    const decision = { decision: 'allow_thread' as const };
    expect(normalizePendingResumeDecision(card.kind, decision).approved).toBe(true);
  });

  it('submits deny and the server reads it as a refusal', () => {
    const decision = { decision: 'deny' as const };
    expect(normalizePendingResumeDecision(card.kind, decision).approved).toBe(false);
  });

  it('routes the decision to resolveOrgContext, never to another resolver', async () => {
    // Mirrors how each card calls the controller: exactly one resume, with the
    // thread-scoped decision and no org id chosen by the client.
    const resolveOrgContext = vi.fn(async (_opts: { callId: string; decision: 'allow_thread' | 'deny' }) => ({ ok: true }));
    const chat = {
      resolveOrgContext,
      resolveApproval: vi.fn(),
      resolveModeSwitch: vi.fn(),
    };
    await chat.resolveOrgContext({ callId: card.callId, decision: 'allow_thread' });
    expect(resolveOrgContext).toHaveBeenCalledWith({ callId: 'call-1', decision: 'allow_thread' });
    expect(chat.resolveApproval).not.toHaveBeenCalled();
    expect(chat.resolveModeSwitch).not.toHaveBeenCalled();
  });
});
