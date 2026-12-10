/**
 * Automation status badge (React).
 *
 * Shows whether an agent automation on a project is active, paused or archived.
 */
import {
  automationStatusLabel,
  automationStatusTone,
  type WorkAutomationStatusLike,
} from '@nexus/work-core';

export interface WorkAutomationStatusBadgeProps {
  automation: WorkAutomationStatusLike | null | undefined;
}

export function WorkAutomationStatusBadge({ automation }: WorkAutomationStatusBadgeProps) {
  const label = automationStatusLabel(automation);
  const tone = automationStatusTone(automation);
  return (
    <span className={`nexus-work-automation-badge nexus-work-automation-badge--${tone}`} title={label}>
      {label}
    </span>
  );
}
