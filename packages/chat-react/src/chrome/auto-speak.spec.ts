import { describe, expect, it, vi } from 'vitest';
import { createAutoSpeakQueue, type AutoSpeakController } from './auto-speak.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('auto-speak queue parallel synthesis', () => {
  it('prepares the next chunk while the current one is still playing', async () => {
    const firstPlay = deferred();
    const events: string[] = [];
    const controller: AutoSpeakController = {
      speak: vi.fn(async () => undefined),
      prepare: vi.fn(async (text: string) => {
        events.push(`prepare:${text}`);
        return { audioUrl: `url:${text}`, workloadId: `w:${text}` };
      }),
      playPrepared: vi.fn(async (url: string) => {
        events.push(`play:${url}`);
        if (url === 'url:one') await firstPlay.promise;
      }),
      cancel: vi.fn(),
    };
    const queue = createAutoSpeakQueue({ createController: () => controller, parallel: true });

    queue.speak('one', 'a1', 't1', { index: 0, total: 2, from: 0, to: 3 });
    queue.speak('two', 'a1', 't1', { index: 1, total: 2, from: 3, to: 6 });

    // Both chunks are synthesised before the first one finishes playing.
    await vi.waitFor(() => {
      expect(controller.prepare).toHaveBeenCalledTimes(2);
      expect(events).toContain('play:url:one');
    });
    expect(events).toContain('prepare:two');
    expect(events).not.toContain('play:url:two');

    firstPlay.resolve();
    await vi.waitFor(() => {
      expect(controller.playPrepared).toHaveBeenCalledWith('url:two');
    });
    // The second chunk was already prepared, so it never falls back to speak().
    expect(controller.speak).not.toHaveBeenCalled();
  });

  it('falls back to sequential speak when the controller has no prepare', async () => {
    const controller: AutoSpeakController = {
      speak: vi.fn(async () => undefined),
      cancel: vi.fn(),
    };
    const queue = createAutoSpeakQueue({ createController: () => controller, parallel: true });
    queue.speak('one', 'a1', 't1', { index: 0, total: 1, from: 0, to: 3 });
    await vi.waitFor(() => {
      expect(controller.speak).toHaveBeenCalledWith('one', { forceRecreate: true });
    });
  });

  it('aborts prepared chunks when playback is cancelled', async () => {
    const signals: AbortSignal[] = [];
    const controller: AutoSpeakController = {
      speak: vi.fn(async () => undefined),
      prepare: vi.fn(async (_text: string, opts?: { signal?: AbortSignal }) => {
        if (opts?.signal) signals.push(opts.signal);
        return new Promise<{ audioUrl: string; workloadId: string } | null>(() => undefined); // never resolves
      }),
      playPrepared: vi.fn(async () => undefined),
      cancel: vi.fn(),
    };
    const queue = createAutoSpeakQueue({ createController: () => controller, parallel: true });
    queue.speak('one', 'a1', 't1', { index: 0, total: 2, from: 0, to: 3 });
    queue.speak('two', 'a1', 't1', { index: 1, total: 2, from: 3, to: 6 });
    await vi.waitFor(() => {
      expect(signals.length).toBeGreaterThan(0);
    });
    queue.cancel();
    expect(signals.some((signal) => signal.aborted)).toBe(true);
  });
});
