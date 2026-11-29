import { describe, expect, it } from 'vitest';
import { HomeCommandError } from './command.js';
import { isPermissionError, normalizePermissionGap } from './permissions.js';

describe('permission gaps', () => {
  it('maps a pending elevation to a grant gap and keeps the descriptor', () => {
    const elevation = { elevationId: 'e1', commandNames: ['anx.crm.lead.list'] };
    const gap = normalizePermissionGap(
      new HomeCommandError({
        message: 'Permission elevation required',
        kind: 'permission_elevation_required',
        elevation,
      }),
      'work',
    );
    expect(gap).toMatchObject({ kind: 'grant', command: 'work' });
    expect((gap as { elevation?: unknown }).elevation).toBe(elevation);
  });

  it('maps a missing app install to an install_app gap', () => {
    const gap = normalizePermissionGap(
      new HomeCommandError({
        message: 'Install the app before reading its tasks',
        code: 'NO_NEXUS_GRANT',
        details: { action: { kind: 'install_app', clientId: 'abc123' }, appName: 'Xcamp' },
      }),
    );
    expect(gap).toEqual({
      kind: 'install_app',
      clientId: 'abc123',
      appName: 'Xcamp',
      message: 'Install the app before reading its tasks',
    });
  });

  it('maps 401/403 to org access', () => {
    const gap = normalizePermissionGap(
      new HomeCommandError({ message: 'Forbidden', status: 403 }),
    );
    expect(gap?.kind).toBe('org_access');
  });

  it('returns null for a non-permission failure', () => {
    expect(normalizePermissionGap(new Error('socket hang up'))).toBeNull();
  });

  it('classifies access failures', () => {
    expect(isPermissionError(new HomeCommandError({ message: 'x', status: 403 }))).toBe(true);
    expect(isPermissionError(new Error('not installed'))).toBe(true);
    expect(isPermissionError(new Error('timeout'))).toBe(false);
  });
});
