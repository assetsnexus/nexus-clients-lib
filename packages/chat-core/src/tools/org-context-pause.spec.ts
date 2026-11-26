import { describe, expect, it } from 'vitest';
import {
  normalizePendingPauseKind,
  normalizePendingResumeDecision,
  parsePendingPauseCard,
} from './pending-pause.js';

const orgPayload = {
  callId: 'call-1',
  name: 'companion_handoff',
  orgId: 'org-1',
  orgName: 'Blue Axion',
  agentName: 'Selene',
  reason: 'This chat has not used this organisation yet.',
  arguments: { orgId: 'org-1', instruction: 'Read the inbox' },
  // Anything extra the server might add must not become a card field.
  items: [{ title: 'secret org item' }],
};

describe('org_context pending pause', () => {
  it('parses the card from its own stream event', () => {
    const card = parsePendingPauseCard('org_context_request', orgPayload);
    expect(card).toMatchObject({
      kind: 'org_context',
      callId: 'call-1',
      name: 'companion_handoff',
      orgId: 'org-1',
      orgName: 'Blue Axion',
      agentName: 'Selene',
    });
  });

  it('never carries org content into the card', () => {
    const card = parsePendingPauseCard('org_context_request', orgPayload);
    expect(JSON.stringify(card)).not.toContain('secret org item');
  });

  it('rejects a payload without an org id, so no empty consent card is shown', () => {
    expect(
      parsePendingPauseCard('org_context_request', { callId: 'call-1', name: 'companion_handoff' }),
    ).toBeNull();
  });

  it('keeps the kind across the stream mapping', () => {
    expect(normalizePendingPauseKind('org_context')).toBe('org_context');
    // An unknown kind still falls back to the client tool rail.
    expect(normalizePendingPauseKind('something_else')).toBe('client_tool');
  });

  it('treats only an explicit thread decision as consent', () => {
    expect(normalizePendingResumeDecision('org_context', { decision: 'allow_thread' }).approved).toBe(
      true,
    );
    expect(normalizePendingResumeDecision('org_context', { decision: 'deny' }).approved).toBe(false);
    expect(normalizePendingResumeDecision('org_context', { decision: 'allow_forever' }).approved).toBe(
      false,
    );
    expect(normalizePendingResumeDecision('org_context', {}).approved).toBe(false);
    // A legacy bare `approved` still counts, matching the server rail.
    expect(normalizePendingResumeDecision('org_context', { approved: true }).approved).toBe(true);
  });
});
