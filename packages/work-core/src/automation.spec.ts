import { describe, expect, it } from 'vitest';
import {
  isAutomationPaused,
  nextCeremony,
  resolveAssignmentMode,
  validateScrumConfig,
} from './automation';

describe('automation helpers', () => {
  it('normalises the assignment mode', () => {
    expect(resolveAssignmentMode('follow')).toBe('follow');
    expect(resolveAssignmentMode('assignee')).toBe('assignee');
    expect(resolveAssignmentMode('nonsense')).toBe('assignment');
    expect(resolveAssignmentMode(undefined)).toBe('assignment');
  });

  it('reads the pause flag', () => {
    expect(isAutomationPaused({ paused: true })).toBe(true);
    expect(isAutomationPaused({ paused: false })).toBe(false);
    expect(isAutomationPaused(null)).toBe(false);
  });

  it('validates a scrum config', () => {
    expect(validateScrumConfig({ ceremonies: [{ kind: 'daily', hour: 9 }] })).toEqual([]);
    expect(validateScrumConfig({ ceremonies: [{ kind: 'daily', hour: 25 }] })).toHaveLength(1);
    expect(validateScrumConfig({ ceremonies: [{ kind: 'weekly', dayOfWeek: 9 }] })).toHaveLength(1);
    expect(validateScrumConfig({ updateDeadlineHours: 0 })).toHaveLength(1);
  });

  it('computes the next daily ceremony', () => {
    const now = new Date('2026-01-05T08:00:00.000Z'); // Monday
    const next = nextCeremony({ ceremonies: [{ kind: 'daily', hour: 9 }] }, now)!;
    expect(next.toISOString()).toBe('2026-01-05T09:00:00.000Z');
    const after = nextCeremony({ ceremonies: [{ kind: 'daily', hour: 9 }] }, new Date('2026-01-05T10:00:00.000Z'))!;
    expect(after.toISOString()).toBe('2026-01-06T09:00:00.000Z');
  });

  it('computes the next weekly ceremony', () => {
    const now = new Date('2026-01-05T08:00:00.000Z'); // Monday
    const next = nextCeremony({ ceremonies: [{ kind: 'weekly', dayOfWeek: 3, hour: 9 }] }, now)!;
    expect(next.toISOString()).toBe('2026-01-07T09:00:00.000Z'); // Wednesday
  });

  it('returns null when there are no daily/weekly ceremonies', () => {
    expect(nextCeremony({ ceremonies: [{ kind: 'custom', expression: 'cron' }] })).toBeNull();
    expect(nextCeremony({})).toBeNull();
  });
});

import { automationStatusLabel, automationStatusTone } from './automation';

describe('automation status badge', () => {
  it('labels active, paused and archived', () => {
    expect(automationStatusLabel({ status: 'active' })).toBe('Active');
    expect(automationStatusLabel({ paused: true })).toBe('Paused');
    expect(automationStatusLabel({ status: 'archived' })).toBe('Archived');
    expect(automationStatusLabel(null)).toBe('Active');
  });

  it('maps status to tones', () => {
    expect(automationStatusTone({ status: 'active' })).toBe('success');
    expect(automationStatusTone({ paused: true })).toBe('warning');
    expect(automationStatusTone({ status: 'archived' })).toBe('neutral');
  });
});
