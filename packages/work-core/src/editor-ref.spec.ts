import { describe, expect, it } from 'vitest';
import { editorRefBadge, editorRefLabel } from './editor-ref';

describe('editorRefLabel', () => {
  it('prefers the resolved display name', () => {
    expect(editorRefLabel({ kind: 'user', displayName: 'Alex' })).toBe('Alex');
  });

  it('never renders a raw id when no name is resolved', () => {
    expect(editorRefLabel({ kind: 'user', aiEmployeeId: 've-123' })).toBe('Member');
    expect(editorRefLabel({ kind: 'headless_agent' })).toBe('Agent');
    expect(editorRefLabel({ kind: 'org_automation' })).toBe('Automation');
    expect(editorRefLabel({ kind: 'app', appClientId: 'client-1' })).toBe('App');
  });

  it('names the human an agent acted for', () => {
    expect(
      editorRefLabel({ kind: 'agent', displayName: 'Selene', onBehalfOfLabel: 'Alex' }),
    ).toBe('Selene (on behalf of Alex)');
  });

  it('handles a missing ref', () => {
    expect(editorRefLabel(null)).toBe('Unknown');
  });
});

describe('editorRefBadge', () => {
  it('maps kinds to tones', () => {
    expect(editorRefBadge({ kind: 'agent' }).tone).toBe('agent');
    expect(editorRefBadge({ kind: 'headless_agent' }).tone).toBe('agent');
    expect(editorRefBadge({ kind: 'org_automation' }).tone).toBe('automation');
    expect(editorRefBadge({ kind: 'app' }).tone).toBe('app');
    expect(editorRefBadge({ kind: 'user' }).tone).toBe('neutral');
  });
});
