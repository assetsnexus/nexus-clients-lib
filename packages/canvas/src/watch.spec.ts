import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCanvasWatcher } from './watch.js';

function client(revs: number[]) {
  let index = 0;
  const calls: string[] = [];
  return {
    calls,
    send: vi.fn(async (command: string) => {
      calls.push(command);
      if (command === 'anx.storage.file.read-text') {
        const revisionNo = revs[Math.min(index++, revs.length - 1)];
        return { responseCode: 200, responseObject: { revisionNo, sha256: `sha-${revisionNo}` } };
      }
      return { responseCode: 200, responseObject: { watched: true } };
    }),
  };
}

afterEach(() => vi.useRealTimers());

describe('createCanvasWatcher', () => {
  it('registers/unregisters watch and fires when the revision changes', async () => {
    vi.useFakeTimers();
    const c = client([1, 1, 2]);
    const changed: number[] = [];
    const watcher = createCanvasWatcher(
      c,
      { fileId: 'f1', intervalMs: 1000, initial: { revisionNo: 1, sha256: 'sha-1' } },
      (snapshot) => changed.push(snapshot.revisionNo),
    );
    watcher.start();
    expect(c.calls).toContain('anx.storage.file.watch');
    await vi.advanceTimersByTimeAsync(1100);
    await vi.advanceTimersByTimeAsync(1100);
    expect(changed).toEqual([2]);
    watcher.stop();
    expect(c.calls).toContain('anx.storage.file.unwatch');
  });

  it('does not fire when nothing changed', async () => {
    vi.useFakeTimers();
    const c = client([5, 5, 5]);
    const changed: number[] = [];
    const watcher = createCanvasWatcher(c, { fileId: 'f1', intervalMs: 1000, initial: { revisionNo: 5 } }, (s) =>
      changed.push(s.revisionNo),
    );
    watcher.start();
    await vi.advanceTimersByTimeAsync(3200);
    expect(changed).toEqual([]);
    watcher.stop();
  });

  it('baselines when no initial snapshot is given', async () => {
    vi.useFakeTimers();
    const c = client([3, 4]);
    const changed: number[] = [];
    const watcher = createCanvasWatcher(c, { fileId: 'f1', intervalMs: 1000 }, (s) => changed.push(s.revisionNo));
    watcher.start();
    await vi.advanceTimersByTimeAsync(1100);
    await vi.advanceTimersByTimeAsync(1100);
    expect(changed).toEqual([4]);
    watcher.stop();
  });

  it('falls back to polling when the push transport errors', async () => {
    vi.useFakeTimers();
    const c = client([1, 2]);
    const watcher = createCanvasWatcher(
      c,
      {
        fileId: 'f1',
        intervalMs: 1000,
        initial: { revisionNo: 1 },
        transport: ({ onError }) => {
          onError?.(new Error('mint failed'));
          return () => undefined;
        },
      },
      () => undefined,
    );
    watcher.start();
    await vi.advanceTimersByTimeAsync(1100);
    expect(c.calls).toContain('anx.storage.file.read-text');
    watcher.stop();
  });

  it('polls the folder cursor for a mini-app canvas and skips the file watch', async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const revs = [1, 2];
    let index = 0;
    const c = {
      send: vi.fn(async (command: string) => {
        calls.push(command);
        if (command === 'anx.storage.folder.revision') {
          const revision = revs[Math.min(index++, revs.length - 1)];
          return { responseCode: 200, responseObject: { revision, fileCount: 3 } };
        }
        return { responseCode: 200, responseObject: {} };
      }),
    };
    const changed: number[] = [];
    const watcher = createCanvasWatcher(
      c,
      { fileId: 'f1', folderId: 'dir1', intervalMs: 1000, initial: { revisionNo: 1 } },
      (snapshot) => changed.push(snapshot.revisionNo),
    );
    watcher.start();
    // A folder watch has no registration command.
    expect(calls).not.toContain('anx.storage.file.watch');
    await vi.advanceTimersByTimeAsync(1100);
    await vi.advanceTimersByTimeAsync(1100);
    expect(calls).toContain('anx.storage.folder.revision');
    expect(changed).toEqual([2]);
    watcher.stop();
    expect(calls).not.toContain('anx.storage.file.unwatch');
  });

  it('uses a push transport instead of polling when supplied', () => {
    const c = client([1]);
    const changed: number[] = [];
    let fire: any = null;
    const off = vi.fn();
    const watcher = createCanvasWatcher(
      c,
      {
        fileId: 'f1',
        transport: ({ onChanged }) => {
          fire = onChanged;
          return off;
        },
      },
      (snapshot) => changed.push(snapshot.revisionNo),
    );
    watcher.start();
    fire?.({ revisionNo: 9 });
    expect(changed).toEqual([9]);
    watcher.stop();
    expect(off).toHaveBeenCalled();
    expect(c.calls).not.toContain('anx.storage.file.read-text');
  });
});
