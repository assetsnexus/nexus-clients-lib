/**
 * Agent-role badge helpers.
 *
 * An agent assigned to a project/task has a role (a system template, a custom
 * role, or a mode). The UI shows a human label and a tone; never a raw id.
 */

export type WorkAgentRoleTone = 'primary' | 'info' | 'warning' | 'neutral';

export interface WorkAgentRoleLike {
  role?: string | null;
  templateId?: string | null;
  mode?: 'follow' | 'assignment' | 'assignee' | null;
  customRole?: { title?: string | null } | null;
}

const ROLE_LABELS: Record<string, string> = {
  project_manager: 'Project manager',
  scrum_master: 'Scrum master',
  contributor: 'Contributor',
  reviewer: 'Reviewer',
  watcher: 'Watcher',
  follow: 'Follower',
  assignee: 'Default assignee',
  assignment: 'Assignment',
};

const ROLE_TONES: Record<string, WorkAgentRoleTone> = {
  project_manager: 'primary',
  scrum_master: 'info',
  reviewer: 'warning',
  watcher: 'neutral',
  contributor: 'neutral',
};

function humanize(id: string): string {
  return id
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/** A human label for the agent's role (custom title wins, then role/template/mode). */
export function agentRoleLabel(input: WorkAgentRoleLike | null | undefined): string {
  if (!input) return 'Assignment';
  const custom = input.customRole?.title?.trim();
  if (custom) return custom;
  const key = (input.role || input.templateId || input.mode || 'assignment').trim();
  return ROLE_LABELS[key] || humanize(key);
}

/** A coarse tone the UI maps to a colour. */
export function agentRoleTone(input: WorkAgentRoleLike | null | undefined): WorkAgentRoleTone {
  const key = (input?.role || input?.templateId || input?.mode || '').trim();
  return ROLE_TONES[key] || 'neutral';
}
