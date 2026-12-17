import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HomeFileRef } from './contracts.js';
import {
  createHomeFileOpenBus,
  deriveNexusPortalBaseUrl,
  getHomeFileOpenActions,
  homeFilePortalPath,
  homeFilePortalUrl,
  openHomeFile,
  registerHomeFileOpenAction,
  resetHomeFileOpenActions,
  resolveHomeFileOpenAction,
  runHomeFileOpenAction,
} from './file-open.js';

const file: HomeFileRef = {
  id: 'f1',
  name: 'report.pdf',
  mimeType: 'application/pdf',
  workspaceId: 'w1',
  source: 'workspace',
  identityKind: 'private',
  openPath: 'bfstorage://w1/f1',
};

afterEach(() => resetHomeFileOpenActions());

describe('home file open registry', () => {
  it('runs the lowest priority action that accepts the file', () => {
    registerHomeFileOpenAction({ id: 'b', priority: 20, open: vi.fn() });
    registerHomeFileOpenAction({
      id: 'a',
      priority: 10,
      canOpen: (f) => f.mimeType === 'application/pdf',
      open: vi.fn(),
    });
    expect(resolveHomeFileOpenAction(file)?.id).toBe('a');
    expect(getHomeFileOpenActions().map((a) => a.id)).toEqual(['a', 'b']);
  });

  it('skips a throwing predicate and unregisters', () => {
    const off = registerHomeFileOpenAction({
      id: 'broken',
      canOpen: () => {
        throw new Error('nope');
      },
      open: vi.fn(),
    });
    registerHomeFileOpenAction({ id: 'ok', open: vi.fn() });
    expect(resolveHomeFileOpenAction(file)?.id).toBe('ok');
    off();
    expect(getHomeFileOpenActions().map((a) => a.id)).toEqual(['ok']);
  });

  it('reports a thrown open so the caller can fall through', async () => {
    const action = { id: 'x', open: vi.fn(async () => Promise.reject(new Error('boom'))) };
    await expect(runHomeFileOpenAction(action, file)).resolves.toBe(false);
  });
});

describe('portal fallback', () => {
  it('builds the user storage-browser path', () => {
    expect(homeFilePortalPath(file)).toBe('/user/storage/browser/w1?file=f1');
  });

  it('uses the b2b surface for org rows', () => {
    expect(homeFilePortalPath({ ...file, identityKind: 'org' })).toBe(
      '/b2b/storage/browser/w1?file=f1',
    );
    expect(homeFilePortalPath({ ...file, source: 'data_room' })).toBe(
      '/b2b/storage/browser/w1?file=f1',
    );
  });

  it('keeps the file id when no bucket is known', () => {
    expect(homeFilePortalPath({ id: 'f1', name: 'a.txt', source: 'storage' })).toBe(
      '/user/storage/browser?file=f1',
    );
  });

  it('derives the portal origin from a region host', () => {
    expect(deriveNexusPortalBaseUrl('https://1.west.eu.region.sandbox.assetsnexus.org')).toBe(
      'https://portal.sandbox.assetsnexus.org',
    );
    expect(deriveNexusPortalBaseUrl('https://127.0.0.1:3005')).toBeNull();
    expect(
      homeFilePortalUrl(file, {
        portalBaseUrl: 'https://portal.example/',
      }),
    ).toBe('https://portal.example/user/storage/browser/w1?file=f1');
  });
});

describe('openHomeFile', () => {
  it('uses the host handler first in auto mode', async () => {
    const onOpenFile = vi.fn();
    const onOpenUrl = vi.fn();
    registerHomeFileOpenAction({ id: 'action', open: vi.fn() });
    const out = await openHomeFile(file, { onOpenFile, onOpenUrl });
    expect(out).toEqual({ via: 'host' });
    expect(onOpenFile).toHaveBeenCalledWith(file);
    expect(onOpenUrl).not.toHaveBeenCalled();
  });

  it('uses a registered action when the host has none', async () => {
    const open = vi.fn();
    registerHomeFileOpenAction({ id: 'action', open });
    const out = await openHomeFile(file, {
      onOpenUrl: vi.fn(),
      portalBaseUrl: 'https://portal.example',
    });
    expect(out).toEqual({ via: 'action', actionId: 'action' });
    expect(open).toHaveBeenCalledWith(file);
  });

  it('honours portal mode even when a host handler exists', async () => {
    const onOpenFile = vi.fn();
    const onOpenUrl = vi.fn();
    const out = await openHomeFile(file, {
      mode: 'portal',
      onOpenFile,
      onOpenUrl,
      portalBaseUrl: 'https://portal.example',
    });
    expect(out).toEqual({ via: 'portal' });
    expect(onOpenFile).not.toHaveBeenCalled();
    expect(onOpenUrl).toHaveBeenCalledWith(
      'https://portal.example/user/storage/browser/w1?file=f1',
    );
  });

  it('opens the portal when nothing handles the file', async () => {
    const onOpenUrl = vi.fn();
    const out = await openHomeFile(file, {
      onOpenUrl,
      portalBaseUrl: 'https://portal.example',
    });
    expect(out).toEqual({ via: 'portal' });
    expect(onOpenUrl).toHaveBeenCalledWith(
      'https://portal.example/user/storage/browser/w1?file=f1',
    );
  });

  it('falls back to the row deep link and reports events', async () => {
    const events = createHomeFileOpenBus();
    const seen: string[] = [];
    events.on('*', (event) => seen.push(event.type));
    const onOpenUrl = vi.fn();
    const out = await openHomeFile(file, { onOpenUrl, events });
    expect(out).toEqual({ via: 'deep-link' });
    expect(onOpenUrl).toHaveBeenCalledWith('bfstorage://w1/f1');
    expect(seen).toEqual(['file.open', 'file.opened']);
  });

  it('reports unavailable without a portal or deep link', async () => {
    const events = createHomeFileOpenBus();
    const failures: string[] = [];
    events.on('file.open_failed', (event) => {
      if (event.type === 'file.open_failed') failures.push(event.via);
    });
    const out = await openHomeFile({ id: 'f2', name: 'a.txt' }, { events });
    expect(out).toEqual({ via: 'unavailable' });
    expect(failures).toEqual(['unavailable']);
  });
});
