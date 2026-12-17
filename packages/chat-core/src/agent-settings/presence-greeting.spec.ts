import { describe, expect, it } from 'vitest';
import {
  PRESENCE_GREETING_DEFAULTS,
  normalizePresenceGreeting,
  patchPresenceGreeting,
  presenceGreetingOrDefaults,
  presenceGreetingSummary,
} from './presence-greeting.js';

describe('presence greeting settings', () => {
  it('returns null for an absent block', () => {
    expect(normalizePresenceGreeting(undefined)).toBeNull();
    expect(normalizePresenceGreeting(null)).toBeNull();
    expect(normalizePresenceGreeting('on')).toBeNull();
  });

  it('normalizes and clamps a block', () => {
    expect(
      normalizePresenceGreeting({ enabled: true, minGapHours: 9999, maxPerDay: 0 }),
    ).toEqual({
      enabled: true,
      minGapHours: 720,
      maxPerDay: 1,
    });
  });

  it('keeps conversation ids and drops junk', () => {
    expect(
      normalizePresenceGreeting({
        enabled: true,
        conversationIds: [' c1 ', '', 42, 'c2'],
      })?.conversationIds,
    ).toEqual(['c1', 'c2']);
  });

  it('returns defaults for a form when absent', () => {
    expect(presenceGreetingOrDefaults(undefined)).toEqual({ ...PRESENCE_GREETING_DEFAULTS });
  });

  it('patches a block without losing the rest', () => {
    const next = patchPresenceGreeting(
      { enabled: true, minGapHours: 4, maxPerDay: 2 },
      { maxPerDay: 5 },
    );
    expect(next).toEqual({ enabled: true, minGapHours: 4, maxPerDay: 5 });
  });

  it('summarizes the setting', () => {
    expect(presenceGreetingSummary(undefined)).toBe('off');
    expect(presenceGreetingSummary({ enabled: true, minGapHours: 2, maxPerDay: 3 })).toBe(
      'on · after 2 hours away · max 3/day',
    );
  });
});
