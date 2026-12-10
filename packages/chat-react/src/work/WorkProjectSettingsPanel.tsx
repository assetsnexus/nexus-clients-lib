/**
 * Project settings panel (React): agents, automations and scrum.
 *
 * Presentational: the host supplies the current settings and wires the commands;
 * this renders the agents list, the add-agent dialog, the recap/report frequency
 * controls, the pause toggle and the scrum config.
 */
import { useState } from 'react';
import { rightsLabel, type WorkAgentRights, type WorkAgentThreadTarget } from '@nexus/work-core';
import {
  WorkAgentAssignDialog,
  type WorkAgentAssignmentDraft,
  type WorkAgentOption,
  type WorkRoleOption,
  type WorkThreadOption,
} from './WorkAgentAssignDialog.js';
import { WorkScrumSettingsPanel, type WorkScrumConfig } from './WorkScrumSettingsPanel.js';
import { WorkAgentRoleBadge } from './WorkAgentRoleBadge.js';
import { WorkAutomationStatusBadge } from './WorkAutomationStatusBadge.js';

export interface WorkProjectAgentRow {
  id: string;
  agentName: string;
  role?: string;
  rights: WorkAgentRights;
  status: 'active' | 'paused' | 'archived';
  threadTarget?: WorkAgentThreadTarget;
}

export interface WorkAutomationConfig {
  recap?: { kind: string; hour?: number; dayOfWeek?: number; expression?: string };
  report?: { kind: string; hour?: number; dayOfWeek?: number; expression?: string };
  paused?: boolean;
}

export interface WorkProjectSettingsPanelProps {
  agents: WorkProjectAgentRow[];
  automation?: WorkAutomationConfig | null;
  scrum?: WorkScrumConfig | null;
  assignableAgents?: WorkAgentOption[];
  roles?: WorkRoleOption[];
  threads?: WorkThreadOption[];
  visibleConversationIds?: string[] | null;
  saving?: boolean;
  error?: string | null;
  onAssignAgent: (draft: WorkAgentAssignmentDraft) => void;
  onRemoveAgent: (assignmentId: string) => void;
  onUpdateAutomation: (automation: WorkAutomationConfig) => void;
  onUpdateScrum: (scrum: WorkScrumConfig) => void;
}

const FREQUENCIES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
];

function frequencyValue(kind?: string): string {
  return kind === 'daily' || kind === 'weekly' ? kind : 'off';
}

export function WorkProjectSettingsPanel({
  agents,
  automation,
  scrum,
  assignableAgents,
  roles,
  threads,
  visibleConversationIds,
  saving,
  error,
  onAssignAgent,
  onRemoveAgent,
  onUpdateAutomation,
  onUpdateScrum,
}: WorkProjectSettingsPanelProps) {
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  const paused = automation?.paused === true;
  const recap = frequencyValue(automation?.recap?.kind);
  const report = frequencyValue(automation?.report?.kind);

  const setFrequency = (field: 'recap' | 'report', value: string) => {
    const next = { ...(automation || {}) };
    if (value === 'off') {
      delete next[field];
    } else {
      next[field] = { kind: value, hour: 9 };
    }
    onUpdateAutomation(next);
  };

  const togglePaused = () => {
    onUpdateAutomation({ ...(automation || {}), paused: !paused });
  };

  return (
    <div className="nexus-work-project-settings">
      <section className="nexus-work-project-settings__agents">
        <div className="nexus-work-project-settings__head">
          <h4>Agents</h4>
          <button type="button" onClick={() => setAssignOpen(true)}>
            + Add agent
          </button>
        </div>
        {agents.length === 0 ? (
          <p className="nexus-work-project-settings__empty">No agents assigned yet.</p>
        ) : (
          <ul className="nexus-work-project-settings__agent-list">
            {agents.map((a) => (
              <li key={a.id} className="nexus-work-project-settings__agent">
                <span className="nexus-work-project-settings__agent-name">{a.agentName}</span>
                {a.role ? <WorkAgentRoleBadge role={{ role: a.role }} /> : null}
                <span className="nexus-work-project-settings__agent-rights">{rightsLabel(a.rights)}</span>
                <WorkAutomationStatusBadge automation={{ status: a.status }} />
                <button type="button" onClick={() => onRemoveAgent(a.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="nexus-work-project-settings__automation">
        <h4>
          Automations <WorkAutomationStatusBadge automation={automation} />
        </h4>
        <label className="nexus-work-field">
          <span>Recap frequency</span>
          <select value={recap} onChange={(e) => setFrequency('recap', e.target.value)}>
            {FREQUENCIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="nexus-work-field">
          <span>Report frequency</span>
          <select value={report} onChange={(e) => setFrequency('report', e.target.value)}>
            {FREQUENCIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="nexus-work-field nexus-work-field--inline">
          <input type="checkbox" checked={paused} onChange={togglePaused} />
          <span>Pause all agent automations on this project</span>
        </label>
      </section>

      <WorkScrumSettingsPanel config={scrum} saving={saving} onSave={onUpdateScrum} />

      {error ? <div className="nexus-work-project-settings__error">{error}</div> : null}

      <WorkAgentAssignDialog
        open={assignOpen}
        targetKind="project"
        targetId=""
        agents={assignableAgents}
        roles={roles}
        threads={threads}
        visibleConversationIds={visibleConversationIds}
        submitting={saving}
        error={assignError}
        onSubmit={(draft) => {
          setAssignError(null);
          onAssignAgent(draft);
          setAssignOpen(false);
        }}
        onClose={() => {
          setAssignOpen(false);
          setAssignError(null);
        }}
      />
    </div>
  );
}
