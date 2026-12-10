/**
 * Project automation helpers: assignment mode, scrum config validation, the
 * next ceremony time and the pause flag. Pure; the backend is the authority.
 */

export type WorkAssignmentMode = 'follow' | 'assignment' | 'assignee';

/** Normalise an assignment mode; anything unknown falls back to `assignment`. */
export function resolveAssignmentMode(mode?: string | null): WorkAssignmentMode {
  return mode === 'follow' || mode === 'assignee' ? mode : 'assignment';
}

export interface WorkAutomationLike {
  paused?: boolean;
}

/** True when the project's agent automations are paused. */
export function isAutomationPaused(automation?: WorkAutomationLike | null): boolean {
  return automation?.paused === true;
}

export interface WorkCeremonyLike {
  kind: 'daily' | 'weekly' | 'custom';
  hour?: number;
  dayOfWeek?: number;
  expression?: string;
}

export interface WorkScrumConfigLike {
  ceremonies?: WorkCeremonyLike[];
  updateDeadlineHours?: number;
  agentSelfInvite?: boolean;
  meetingProvider?: string;
}

/** Returns a list of human-readable validation errors (empty = valid). */
export function validateScrumConfig(config?: WorkScrumConfigLike | null): string[] {
  const errors: string[] = [];
  for (const c of config?.ceremonies || []) {
    if (c.hour != null && (c.hour < 0 || c.hour > 23)) {
      errors.push('ceremony hour must be between 0 and 23');
    }
    if (c.kind === 'weekly' && c.dayOfWeek != null && (c.dayOfWeek < 0 || c.dayOfWeek > 6)) {
      errors.push('ceremony dayOfWeek must be between 0 and 6');
    }
  }
  if (config?.updateDeadlineHours != null && config.updateDeadlineHours <= 0) {
    errors.push('updateDeadlineHours must be positive');
  }
  return errors;
}

/**
 * The soonest daily/weekly ceremony after `now` (UTC). `custom` ceremonies are
 * skipped (their expression is evaluated server-side).
 */
export function nextCeremony(
  config?: WorkScrumConfigLike | null,
  now: Date = new Date(),
): Date | null {
  let best: Date | null = null;
  for (const c of config?.ceremonies || []) {
    if (c.kind === 'custom') continue;
    const hour = c.hour ?? 9;
    const candidate = new Date(now);
    candidate.setUTCMinutes(0, 0, 0);
    candidate.setUTCHours(hour);
    if (c.kind === 'daily') {
      if (candidate.getTime() <= now.getTime()) candidate.setUTCDate(candidate.getUTCDate() + 1);
    } else {
      const targetDay = c.dayOfWeek ?? 1;
      let delta = (targetDay - candidate.getUTCDay() + 7) % 7;
      if (delta === 0 && candidate.getTime() <= now.getTime()) delta = 7;
      candidate.setUTCDate(candidate.getUTCDate() + delta);
    }
    if (!best || candidate.getTime() < best.getTime()) best = candidate;
  }
  return best;
}

export type WorkAutomationStatusTone = 'success' | 'warning' | 'neutral';

export interface WorkAutomationStatusLike {
  status?: 'active' | 'paused' | 'archived' | null;
  paused?: boolean;
}

/** A human label for an agent automation's status. */
export function automationStatusLabel(input?: WorkAutomationStatusLike | null): string {
  if (input?.status === 'archived') return 'Archived';
  if (input?.paused === true || input?.status === 'paused') return 'Paused';
  return 'Active';
}

/** A coarse tone for the automation status badge. */
export function automationStatusTone(input?: WorkAutomationStatusLike | null): WorkAutomationStatusTone {
  if (input?.status === 'archived') return 'neutral';
  if (input?.paused === true || input?.status === 'paused') return 'warning';
  return 'success';
}
