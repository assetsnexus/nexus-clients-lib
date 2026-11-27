import { describe, expect, it } from 'vitest';
import { VoiceActivityStore } from './voice-activity-store.js';

function store(): VoiceActivityStore {
  return new VoiceActivityStore();
}

describe('VoiceActivityStore', () => {
  it('records the speaking agent, source and chunk', () => {
    const s = store();
    s.speakingStart('c1', 'turn-1', 'hello', {
      agentId: 'agent-1',
      source: 'auto',
      chunk: { index: 0, total: 2, from: 0, to: 5, status: 'playing' },
    });
    const state = s.getState('c1');
    expect(state).toMatchObject({
      speaking: true,
      agentId: 'agent-1',
      source: 'auto',
      turnId: 'turn-1',
      text: 'hello',
    });
    expect(state.chunk?.status).toBe('playing');
    s.close();
  });

  it('ignores a stop from a rail that does not own the utterance', () => {
    const s = store();
    s.speakingStart('c1', 'turn-1', 'hello', { source: 'auto' });
    s.speakingEnd('c1', { source: 'manual' });
    expect(s.getState('c1').speaking).toBe(true);
    s.speakingEnd('c1', { source: 'auto' });
    expect(s.getState('c1').speaking).toBe(false);
    s.close();
  });

  it('updates chunk progress without ending the utterance', () => {
    const s = store();
    s.speakingStart('c1', 'turn-1', 'hello', { source: 'auto' });
    s.chunkProgress('c1', { index: 1, total: 3, from: 5, to: 10, status: 'done' });
    expect(s.getState('c1').chunk).toMatchObject({ index: 1, status: 'done' });
    expect(s.getState('c1').speaking).toBe(true);
    s.close();
  });

  it('remembers spoken content per conversation', () => {
    const s = store();
    expect(s.isSpoken('c1', 'abc')).toBe(false);
    s.markSpoken('c1', 'abc');
    expect(s.isSpoken('c1', 'abc')).toBe(true);
    expect(s.isSpoken('c2', 'abc')).toBe(false);
    s.close();
  });

  it('notifies subscribers and mirrors the toggle', () => {
    const s = store();
    const events: string[] = [];
    const unsubscribe = s.subscribe((event) => events.push(event.type));
    s.setAutoVoice('c1', true);
    expect(s.getState('c1').autoVoice).toBe(true);
    expect(events).toContain('auto-voice-toggle');
    unsubscribe();
    s.close();
  });

  it('mirrors a toggle from another window via the storage event', () => {
    const listeners = new Set<(event: StorageEvent) => void>();
    const fakeWindow = {
      addEventListener: (_type: string, fn: (event: StorageEvent) => void) => listeners.add(fn),
      removeEventListener: (_type: string, fn: (event: StorageEvent) => void) =>
        listeners.delete(fn),
    };
    const globals = globalThis as { window?: unknown };
    const original = globals.window;
    globals.window = fakeWindow;
    try {
      const s = new VoiceActivityStore();
      expect(s.getState('c1').autoVoice).toBe(false);
      for (const fn of listeners) {
        fn({ key: 'anx-voice-auto:c1', newValue: '1' } as StorageEvent);
      }
      expect(s.getState('c1').autoVoice).toBe(true);
      // A key from another rail must not be treated as an auto-voice toggle.
      for (const fn of listeners) {
        fn({ key: 'anx-voice-spoken-v1', newValue: '{}' } as StorageEvent);
      }
      expect(s.getState('c1').autoVoice).toBe(true);
      s.close();
      expect(listeners.size).toBe(0);
    } finally {
      globals.window = original;
    }
  });
});
