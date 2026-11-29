import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCanvasStreamTransport, type CanvasWebSocketLike } from './stream.js';

function fakeSocket() {
  const socket: CanvasWebSocketLike & { url?: string } = {
    onmessage: null,
    onclose: null,
    onerror: null,
    close: vi.fn(),
  };
  return socket;
}

function command(ok = true) {
  return {
    send: vi.fn(async (name: string) => {
      if (name !== 'anx.storage.file.stream-token') return { responseCode: 200 };
      if (!ok) return { ok: false, code: 'STREAM_TOKEN_UNAVAILABLE', message: 'nope' };
      return {
        responseCode: 200,
        responseObject: {
          endpoints: ['wss://inference.example/anx/stream'],
          token: 'tok-1',
          resourceId: 'f1',
          purpose: 'canvas',
        },
      };
    }),
  };
}

afterEach(() => vi.useRealTimers());

describe('createCanvasStreamTransport', () => {
  it('mints a canvas token, connects, and forwards file.changed', async () => {
    const c = command();
    const socket = fakeSocket();
    const connect = vi.fn((url: string) => {
      socket.url = url;
      return socket;
    });
    const onChanged = vi.fn();
    const transport = createCanvasStreamTransport(c, { fileId: 'f1', connect });
    const off = transport({ fileId: 'f1', onChanged });

    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    expect(c.send).toHaveBeenCalledWith('anx.storage.file.stream-token', { fileId: 'f1' });
    expect(socket.url).toContain('purpose=canvas');
    expect(socket.url).toContain('resourceId=f1');
    expect(socket.url).toContain('token=tok-1');

    socket.onmessage?.({ data: JSON.stringify({ type: 'file.changed', data: { revisionNo: 4, sha256: 's4' } }) });
    expect(onChanged).toHaveBeenCalledWith({ revisionNo: 4, sha256: 's4' });

    off();
    expect(socket.close).toHaveBeenCalled();
  });

  it('mints a folder token for a mini-app canvas', async () => {
    const c = {
      send: vi.fn(async () => ({
        responseCode: 200,
        responseObject: {
          endpoints: ['wss://inference.example/anx/stream'],
          token: 'tok-1',
          resourceId: 'folder:dir1',
          purpose: 'canvas',
        },
      })),
    };
    const socket = fakeSocket();
    const connect = vi.fn((url: string) => {
      socket.url = url;
      return socket;
    });
    const transport = createCanvasStreamTransport(c, { fileId: 'f1', folderId: 'dir1', connect });
    const off = transport({ fileId: 'f1', folderId: 'dir1', onChanged: vi.fn() });
    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    expect(c.send).toHaveBeenCalledWith('anx.storage.file.stream-token', { folderId: 'dir1' });
    expect(socket.url).toContain('resourceId=folder%3Adir1');
    off();
  });

  it('reports an error when the token cannot be minted', async () => {
    const c = command(false);
    const onError = vi.fn();
    const transport = createCanvasStreamTransport(c, {
      fileId: 'f1',
      connect: () => fakeSocket(),
      reconnectMs: 10_000,
    });
    const off = transport({ fileId: 'f1', onChanged: vi.fn(), onError });
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    off();
  });

  it('reconnects after the socket closes', async () => {
    vi.useFakeTimers();
    const c = command();
    const sockets: Array<ReturnType<typeof fakeSocket>> = [];
    const connect = vi.fn(() => {
      const socket = fakeSocket();
      sockets.push(socket);
      return socket;
    });
    const transport = createCanvasStreamTransport(c, {
      fileId: 'f1',
      connect,
      reconnectMs: 1000,
    });
    const off = transport({ fileId: 'f1', onChanged: vi.fn() });
    await vi.advanceTimersByTimeAsync(0);
    expect(connect).toHaveBeenCalledTimes(1);

    sockets[0].onclose?.();
    await vi.advanceTimersByTimeAsync(1000);
    expect(connect).toHaveBeenCalledTimes(2);
    off();
  });

  it('ignores malformed frames', async () => {
    const c = command();
    const socket = fakeSocket();
    const onChanged = vi.fn();
    const transport = createCanvasStreamTransport(c, { fileId: 'f1', connect: () => socket });
    const off = transport({ fileId: 'f1', onChanged });
    await vi.waitFor(() => expect(socket.onmessage).toBeTypeOf('function'));
    socket.onmessage?.({ data: 'not json' });
    socket.onmessage?.({ data: JSON.stringify({ type: 'other' }) });
    expect(onChanged).not.toHaveBeenCalled();
    off();
  });
});
