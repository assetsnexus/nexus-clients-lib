/**
 * Agent role badge (React).
 *
 * Shows the role an agent holds on a project/task (system template, custom role
 * or mode) with a human label and a tone — never a raw id.
 */
import { agentRoleLabel, agentRoleTone, type WorkAgentRoleLike } from '@nexus/work-core';

export interface WorkAgentRoleBadgeProps {
  role: WorkAgentRoleLike | null | undefined;
}

export function WorkAgentRoleBadge({ role }: WorkAgentRoleBadgeProps) {
  const label = agentRoleLabel(role);
  const tone = agentRoleTone(role);
  return (
    <span className={`nexus-work-role-badge nexus-work-role-badge--${tone}`} title={label}>
      {label}
    </span>
  );
}
