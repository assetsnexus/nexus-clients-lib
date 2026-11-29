import { describe, expect, it, vi } from 'vitest';
import { createCanvasPresence, type CanvasPresencePeer } from './presence.js';
import type { CanvasCommandClient } from './api.js';

const ok = (responseObject: unknown) => ({ responseCode: 200, responseObject });

function client(routes: Record<string, (payload?: Record<string, unknown>) => unknown>) {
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

describe('createCanvasPresence', () => {
  it('subscribes on start and reports the peer list', async () => {
    const peers: CanvasPresencePeer[] = [
      { userId: 'u1', displayName: 'Ada', lastSeen: 1 },
      { userId: 'u2' },
    ];
    const { instance, calls } = client({
      'anx.storage.collab.subscribe': () => ok({ fileId: 'f1', peers }),
    });
    const seen: CanvasPresencePeer[][] = [];
    const presence = createCanvasPresence(instance, {
      fileId: 'f1',
      displayName: 'Me',
      onPeers: (list) => seen.push([...list]),
    });
    presence.start();
    await vi.waitFor(() => expect(seen.length).toBe(1));
    expect(calls[0]).toEqual({
      command: 'anx.storage.collab.subscribe',
      payload: { fileId: 'f1', displayName: 'Me' },
    });
    expect(seen[0]).toEqual(peers);
    expect(presence.peers()).toEqual(peers);
    presence.stop();
  });

  it('refreshes over the presence command and tolerates failures', async () => {
    let fail = false;
    const { instance } = client({
      'anx.storage.collab.subscribe': () => ok({ peers: [] }),
      'anx.storage.collab.presence': () => {
        if (fail) throw new Error('boom');
        return ok({ peers: [{ userId: 'u9', displayName: 'Grace' }] });
      },
    });
    const errors: unknown[] = [];
    const seen: CanvasPresencePeer[][] = [];
    const presence = createCanvasPresence(instance, {
      fileId: 'f1',
      onPeers: (list) => seen.push([...list]),
      onError: (error) => errors.push(error),
    });
    presence.start();
    await presence.refresh();
    expect(seen.at(-1)).toEqual([{ userId: 'u9', displayName: 'Grace' }]);

    fail = true;
    await presence.refresh();
    expect(errors).toHaveLength(1);
    // A failed refresh leaves the last known peers in place.
    expect(presence.peers()).toEqual([{ userId: 'u9', displayName: 'Grace' }]);
    presence.stop();
  });

  it('drops malformed peer rows and clears on stop', async () => {
    const { instance } = client({
      'anx.storage.collab.subscribe': () =>
        ok({ peers: [{ userId: 'u1' }, { displayName: 'no id' }, null, 'nope'] }),
    });
    const presence = createCanvasPresence(instance, { fileId: 'f1' });
    presence.start();
    await vi.waitFor(() => expect(presence.peers()).toHaveLength(1));
    expect(presence.peers()).toEqual([{ userId: 'u1' }]);
    presence.stop();
    expect(presence.peers()).toEqual([]);
  });

  it('treats an error envelope as an empty peer list', async () => {
    const { instance } = client({
      'anx.storage.collab.subscribe': () => ({ responseCode: 403, responseObject: { error: 'nope' } }),
    });
    const presence = createCanvasPresence(instance, { fileId: 'f1' });
    presence.start();
    await vi.waitFor(() => expect(presence.peers()).toEqual([]));
    presence.stop();
  });
});
