/**
 * Presence greeting settings — shared by every Nexus client.
 *
 * The backend (`Agent.presenceGreeting`) wakes an agent when its owner comes
 * online after a gap. This module is the framework-agnostic contract the portal
 * (Vue) and the desktop app (React) both use, so the toggle, defaults and
 * validation cannot drift between clients.
 *
 * The setting is optional: `normalizePresenceGreeting` returns `null` when the
 * agent has no block, and `presenceGreetingOrDefaults` returns the UI defaults.
 */

export type PresenceGreetingSettings = {
  enabled: boolean;
  /** Minimum hours since the owner was last seen before a greeting is worth it. */
  minGapHours: number;
  /** Hard cap on greetings per agent per day. */
  maxPerDay: number;
  /** Optional conversation ids to greet in; empty means the most recent DM. */
  conversationIds?: string[];
};

export const PRESENCE_GREETING_DEFAULTS: Readonly<PresenceGreetingSettings> = Object.freeze({
  enabled: false,
  minGapHours: 2,
  maxPerDay: 3,
});

export const PRESENCE_GREETING_MIN_GAP_HOURS_MIN = 0;
export const PRESENCE_GREETING_MIN_GAP_HOURS_MAX = 720;
export const PRESENCE_GREETING_MAX_PER_DAY_MIN = 1;
export const PRESENCE_GREETING_MAX_PER_DAY_MAX = 24;
export const PRESENCE_GREETING_MAX_CONVERSATIONS = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/**
 * Normalize a persisted/patched block. Returns `null` when the value is absent
 * (the agent has no presence greeting), so callers can keep the field omitted.
 */
export function normalizePresenceGreeting(raw: unknown): PresenceGreetingSettings | null {
  if (!isRecord(raw)) return null;
  const conversationIds = Array.isArray(raw.conversationIds)
    ? raw.conversationIds
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter(Boolean)
        .slice(0, PRESENCE_GREETING_MAX_CONVERSATIONS)
    : undefined;
  return {
    enabled: raw.enabled === true,
    minGapHours: clampInt(
      raw.minGapHours,
      PRESENCE_GREETING_MIN_GAP_HOURS_MIN,
      PRESENCE_GREETING_MIN_GAP_HOURS_MAX,
      PRESENCE_GREETING_DEFAULTS.minGapHours,
    ),
    maxPerDay: clampInt(
      raw.maxPerDay,
      PRESENCE_GREETING_MAX_PER_DAY_MIN,
      PRESENCE_GREETING_MAX_PER_DAY_MAX,
      PRESENCE_GREETING_DEFAULTS.maxPerDay,
    ),
    ...(conversationIds?.length ? { conversationIds } : {}),
  };
}

/** The block for a UI form: the persisted value, or the defaults when absent. */
export function presenceGreetingOrDefaults(raw: unknown): PresenceGreetingSettings {
  return normalizePresenceGreeting(raw) ?? { ...PRESENCE_GREETING_DEFAULTS };
}

/** Apply a partial edit to a block, clamped and normalized. */
export function patchPresenceGreeting(
  current: unknown,
  patch: Partial<PresenceGreetingSettings>,
): PresenceGreetingSettings {
  return (
    normalizePresenceGreeting({ ...presenceGreetingOrDefaults(current), ...patch }) ?? {
      ...PRESENCE_GREETING_DEFAULTS,
    }
  );
}

/** One-line summary for a settings row / debug surface. */
export function presenceGreetingSummary(raw: unknown): string {
  const settings = normalizePresenceGreeting(raw);
  if (!settings?.enabled) return 'off';
  const gap = settings.minGapHours === 1 ? '1 hour' : `${settings.minGapHours} hours`;
  return `on · after ${gap} away · max ${settings.maxPerDay}/day`;
}
