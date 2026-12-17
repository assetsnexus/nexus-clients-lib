import { describe, expect, it } from 'vitest';
import { HomeCommandError } from './command.js';
import { grantScopeForCommand, isPermissionError, normalizePermissionGap } from './permissions.js';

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

describe('grant-expansion recognition', () => {
  it('treats the BFF allowlist rejection as a grant gap, not a generic error', () => {
    const gap = normalizePermissionGap(
      new HomeCommandError({ message: 'COMMAND_NOT_ALLOWED', code: 'COMMAND_NOT_ALLOWED', status: 403 }),
      'anx.tasks.list',
    );
    expect(gap).toMatchObject({ kind: 'grant', command: 'anx.tasks.list' });
  });

  it('treats a region grant gate as a grant gap', () => {
    for (const code of ['APP_COMMAND_FORBIDDEN', 'APP_ACCESS_FORBIDDEN']) {
      const gap = normalizePermissionGap(
        new HomeCommandError({ message: 'not allowed', code, status: 403 }),
        'anx.crm.interaction.recent',
      );
      expect(gap).toMatchObject({ kind: 'grant', command: 'anx.crm.interaction.recent' });
    }
  });

  it('treats a missing Nexus grant as a grant gap (sign in)', () => {
    const gap = normalizePermissionGap(
      new HomeCommandError({ message: 'No Nexus grant', code: 'NO_NEXUS_GRANT' }),
      'anx.notification.list',
    );
    expect(gap).toMatchObject({ kind: 'grant', command: 'anx.notification.list' });
  });

  it('maps an explicit org-membership code to org_access', () => {
    const gap = normalizePermissionGap(
      new HomeCommandError({ message: 'org required', code: 'ORG_MEMBERSHIP_REQUIRED', status: 403 }),
    );
    expect(gap?.kind).toBe('org_access');
  });

  it('classifies the new codes as permission errors', () => {
    expect(isPermissionError(new HomeCommandError({ message: 'x', code: 'COMMAND_NOT_ALLOWED' }))).toBe(true);
    expect(isPermissionError(new HomeCommandError({ message: 'x', code: 'APP_COMMAND_FORBIDDEN' }))).toBe(true);
    expect(isPermissionError(new HomeCommandError({ message: 'x', code: 'NO_NEXUS_GRANT' }))).toBe(true);
  });
});

describe('grantScopeForCommand', () => {
  it('maps work, crm, notifications, files, chat and voice commands to their capability set', () => {
    expect(grantScopeForCommand('anx.tasks.list')).toBe('work');
    expect(grantScopeForCommand('anx.notes.list')).toBe('work');
    expect(grantScopeForCommand('anx.objects.list')).toBe('work');
    expect(grantScopeForCommand('anx.crm.interaction.recent')).toBe('crm');
    expect(grantScopeForCommand('anx.notification.list')).toBe('notifications');
    expect(grantScopeForCommand('anx.file.list')).toBe('files');
    expect(grantScopeForCommand('anx.communicate.conversations.list')).toBe('chat:conversations');
    expect(grantScopeForCommand('anx.inference.stt.create')).toBe('voice');
    expect(grantScopeForCommand('anx.ai-agents.app-installs.list')).toBe('app-agent');
  });

  it('returns undefined for a command outside the capability sets', () => {
    expect(grantScopeForCommand('anx.workspace.list.all')).toBeUndefined();
    expect(grantScopeForCommand(undefined)).toBeUndefined();
  });
});

describe('grant gap copy', () => {
  it('never shows the raw code above the Grant-access button', () => {
    const gap = normalizePermissionGap(
      new HomeCommandError({ message: 'COMMAND_NOT_ALLOWED', code: 'COMMAND_NOT_ALLOWED', status: 403 }),
      'anx.tasks.list',
    );
    expect(gap?.kind).toBe('grant');
    expect(gap?.message).not.toContain('COMMAND_NOT_ALLOWED');
    expect(gap?.message).toBe('This app needs access to show this.');
  });

  it('tells the person to sign in when there is no Nexus grant', () => {
    const gap = normalizePermissionGap(
      new HomeCommandError({ message: 'No Nexus grant', code: 'NO_NEXUS_GRANT' }),
      'anx.notification.list',
    );
    expect(gap?.message).toBe('Sign in with Nexus to see this.');
  });
});
