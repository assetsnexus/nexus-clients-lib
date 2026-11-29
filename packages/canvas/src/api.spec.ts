import { describe, expect, it } from 'vitest';
import { createCanvas, listCanvasBuckets, type CanvasCommandClient } from './api.js';

type Route = (payload?: Record<string, unknown>) => unknown;

function client(routes: Record<string, Route>) {
  const calls: Array<{ command: string; payload?: Record<string, unknown> }> = [];
  const instance: CanvasCommandClient = {
    async send(command, payload) {
      calls.push({ command, payload });
      const route = routes[command];
      if (!route) throw new Error(`unexpected command ${command}`);
      return route(payload);
    },
  };
  return { instance, calls };
}

const ok = (responseObject: unknown) => ({ responseCode: 200, responseObject });

describe('listCanvasBuckets', () => {
  it('maps private and org buckets', async () => {
    const { instance } = client({
      'anx.storage.workspace.list': () =>
        ok({
          items: [
            { _id: 'b1', name: 'Mine', ownerUserId: 'u1' },
            { _id: 'b2', name: 'Org', orgId: 'o1' },
          ],
        }),
    });
    await expect(listCanvasBuckets(instance)).resolves.toEqual([
      { id: 'b1', name: 'Mine', scope: 'private', ownerUserId: 'u1' },
      { id: 'b2', name: 'Org', scope: 'org', orgId: 'o1' },
    ]);
  });
});

describe('createCanvas', () => {
  function routes(existingFolders: string[] = []): Record<string, Route> {
    return {
      'anx.storage.workspace.folder.list': () =>
        ok({ items: existingFolders.map((name) => ({ _id: `f-${name}`, name })) }),
      'anx.storage.workspace.folder.create': (payload) =>
        ok({ _id: `f-${String(payload?.name)}`, name: payload?.name }),
      'anx.file.upload-init': (payload) =>
        ok({ fileId: `file-${String(payload?.originalName)}` }),
      'anx.file.upload-complete': () => ok({ ok: true }),
    };
  }

  it('creates a markdown canvas under /nexus/org with the org DEK', async () => {
    const { instance, calls } = client(routes(['nexus', 'org', 'canvas']));
    const result = await createCanvas(instance, {
      workspaceId: 'b2',
      bucketScope: 'org',
      visibility: 'org',
      name: 'Ops Board',
      content: '# Hello',
    });
    expect(result).toMatchObject({
      canvasPath: '/nexus/org/canvas/ops-board.canvas.md',
      kind: 'markdown',
      fileId: 'file-ops-board.canvas.md',
    });
    const init = calls.find((call) => call.command === 'anx.file.upload-init');
    expect(init?.payload).toMatchObject({
      folderId: 'f-canvas',
      originalName: 'ops-board.canvas.md',
      contentType: 'text/markdown',
      encryptionTier: 'org',
    });
    expect(calls.some((call) => call.command === 'anx.storage.workspace.folder.create')).toBe(false);
  });

  it('creates a member-private canvas with the member key', async () => {
    const { instance, calls } = client(routes());
    const result = await createCanvas(instance, {
      workspaceId: 'b2',
      bucketScope: 'org',
      visibility: 'member',
      memberId: 'm1',
      name: 'Private',
    });
    expect(result.canvasPath).toBe('/nexus/org_members/m1/canvas/private.canvas.md');
    const init = calls.find((call) => call.command === 'anx.file.upload-init');
    expect(init?.payload).toMatchObject({ encryptionTier: 'user-known' });
    const created = calls
      .filter((call) => call.command === 'anx.storage.workspace.folder.create')
      .map((call) => call.payload?.name);
    expect(created).toEqual(['nexus', 'org_members', 'm1', 'canvas']);
  });

  it('creates an html mini-app folder with a manifest and entry', async () => {
    const { instance, calls } = client(routes(['nexus', 'org', 'canvas']));
    const result = await createCanvas(instance, {
      workspaceId: 'b2',
      bucketScope: 'org',
      visibility: 'org',
      name: 'Board',
      template: 'html',
      html: '<h1>Board</h1>',
    });
    expect(result).toMatchObject({
      canvasPath: '/nexus/org/canvas/board.canvas.md',
      kind: 'mini-app',
      folderId: 'f-board.canvas.md',
    });
    const names = calls
      .filter((call) => call.command === 'anx.file.upload-init')
      .map((call) => call.payload?.originalName);
    expect(names).toEqual(['manifest.json', 'index.html']);
    const manifestInit = calls.find(
      (call) =>
        call.command === 'anx.file.upload-init' &&
        call.payload?.originalName === 'manifest.json',
    );
    expect(manifestInit?.payload).toMatchObject({ encryptionTier: 'org' });
  });
});
