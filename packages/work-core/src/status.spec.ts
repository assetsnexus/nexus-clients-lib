import { describe, expect, it } from 'vitest';
import {
  canTransition,
  isTerminalStatus,
  DEFAULT_STATUS_TRANSITIONS,
  WORK_TASK_STATUSES,
} from './status';

describe('status transitions', () => {
  it('allows the default forward transitions', () => {
    expect(canTransition('open', 'in_progress')).toBe(true);
    expect(canTransition('in_progress', 'done')).toBe(true);
    expect(canTransition('blocked', 'open')).toBe(true);
  });

  it('treats a no-op transition as allowed', () => {
    expect(canTransition('open', 'open')).toBe(true);
  });

  it('rejects a transition not in the map', () => {
    expect(canTransition('done', 'in_progress')).toBe(false);
    expect(canTransition('cancelled', 'done')).toBe(false);
  });

  it('honours a custom transitions map', () => {
    const custom = { open: ['done'], done: [] };
    expect(canTransition('open', 'done', custom)).toBe(true);
    expect(canTransition('open', 'in_progress', custom)).toBe(false);
  });

  it('marks done and cancelled as terminal', () => {
    expect(isTerminalStatus('done')).toBe(true);
    expect(isTerminalStatus('cancelled')).toBe(true);
    expect(isTerminalStatus('open')).toBe(false);
  });

  it('covers every status in the default map', () => {
    for (const s of WORK_TASK_STATUSES) {
      expect(DEFAULT_STATUS_TRANSITIONS[s]).toBeDefined();
    }
  });
});
