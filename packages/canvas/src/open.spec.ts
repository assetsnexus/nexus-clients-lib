import { describe, expect, it, vi } from 'vitest';
import {
  canvasPortalUrl,
  derivePortalBaseUrl,
  openCanvas,
  resolvePortalBaseUrl,
} from './open.js';

describe('derivePortalBaseUrl', () => {
  it('maps a sandbox region host to the sandbox portal', () => {
    expect(derivePortalBaseUrl('https://1.west.eu.region.sandbox.assetsnexus.org')).toBe(
      'https://portal.sandbox.assetsnexus.org',
    );
    expect(derivePortalBaseUrl('https://comhub.west.eu.region.sandbox.assetsnexus.org')).toBe(
      'https://portal.sandbox.assetsnexus.org',
    );
  });

  it('returns null for local/self-hosted regions', () => {
    expect(derivePortalBaseUrl('https://127.0.0.1:3005')).toBeNull();
    expect(derivePortalBaseUrl('http://localhost:3005')).toBeNull();
    expect(derivePortalBaseUrl('')).toBeNull();
    expect(derivePortalBaseUrl('not a url')).toBeNull();
  });

  it('prefers an explicit portal base and strips trailing slashes', () => {
    expect(
      resolvePortalBaseUrl({ portalBaseUrl: 'https://portal.example/', regionBaseUrl: 'https://x' }),
    ).toBe('https://portal.example');
  });
});

describe('canvasPortalUrl', () => {
  const base = { portalBaseUrl: 'https://portal.example' };

  it('builds the user workspace deep link with the file id', () => {
    expect(canvasPortalUrl({ workspaceId: 'w1', fileId: 'f1' }, base)).toBe(
      'https://portal.example/user/workspaces/w1?fileId=f1',
    );
  });

  it('builds the b2b link for an org canvas and carries the folder id', () => {
    expect(
      canvasPortalUrl({ workspaceId: 'w1', folderId: 'fold1', orgId: 'o1', name: 'Board' }, base),
    ).toBe('https://portal.example/b2b/workspaces/w1?folderId=fold1&name=Board');
  });

  it('falls back to the storage overview without a workspace', () => {
    expect(canvasPortalUrl({ fileId: 'f1' }, base)).toBe(
      'https://portal.example/user/storage/overview?fileId=f1',
    );
  });

  it('returns null when no portal origin is known', () => {
    expect(canvasPortalUrl({ workspaceId: 'w1' }, { regionBaseUrl: 'https://127.0.0.1:3005' })).toBeNull();
  });
});

describe('openCanvas', () => {
  it('uses the host view when it handles the canvas', async () => {
    const openCanvasHost = vi.fn().mockResolvedValue(true);
    const openExternal = vi.fn();
    await expect(
      openCanvas({ fileId: 'f1' }, { openCanvas: openCanvasHost, openExternal }),
    ).resolves.toBe('host');
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('redirects to the portal when the host has no view', async () => {
    const openExternal = vi.fn();
    await expect(
      openCanvas(
        { workspaceId: 'w1', fileId: 'f1' },
        { openExternal, portalBaseUrl: 'https://portal.example' },
      ),
    ).resolves.toBe('portal');
    expect(openExternal).toHaveBeenCalledWith('https://portal.example/user/workspaces/w1?fileId=f1');
  });

  it('falls through when the host view declines', async () => {
    const openExternal = vi.fn();
    await expect(
      openCanvas(
        { workspaceId: 'w1' },
        { openCanvas: () => false, openExternal, portalBaseUrl: 'https://portal.example' },
      ),
    ).resolves.toBe('portal');
    expect(openExternal).toHaveBeenCalled();
  });

  it('returns unavailable without a portal origin', async () => {
    await expect(openCanvas({ fileId: 'f1' }, { regionBaseUrl: 'https://127.0.0.1:3005' })).resolves.toBe(
      'unavailable',
    );
  });
});
