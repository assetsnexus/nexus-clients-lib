/**
 * Agent assignment dialog (React).
 *
 * Presentational: the host supplies the assignable agents, roles and threads and
 * wires the command; this collects the assignment config (mode, role,
 * instruction, rights, thread target, notify channel) and calls `onSubmit`.
 * The thread dropdown is filtered to threads the caller may see.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  filterVisibleThreads,
  rightsLabel,
  type WorkAgentRights,
  type WorkAgentThreadTarget,
} from '@nexus/work-core';

export type WorkAssignmentMode = 'follow' | 'assignment' | 'assignee';
export type WorkNotifyChannel = 'default' | 'latest_conversation_with_me' | 'dm';

export interface WorkAgentOption {
  id: string;
  name: string;
}
export interface WorkRoleOption {
  id: string;
  label: string;
}
export interface WorkThreadOption {
  id: string;
  title?: string;
}

export interface WorkAgentAssignmentDraft {
  targetKind: 'task' | 'project';
  targetId: string;
  aiEmployeeId: string;
  mode: WorkAssignmentMode;
  role?: string;
  instructionPrompt?: string;
  rights: WorkAgentRights;
  threadTarget: WorkAgentThreadTarget;
  notifyChannel: WorkNotifyChannel;
}

export interface WorkAgentAssignDialogProps {
  open: boolean;
  targetKind: 'task' | 'project';
  targetId: string;
  agents?: WorkAgentOption[];
  roles?: WorkRoleOption[];
  threads?: WorkThreadOption[];
  /** Threads the caller may target; null/undefined means "all visible". */
  visibleConversationIds?: string[] | null;
  initial?: Partial<WorkAgentAssignmentDraft>;
  submitting?: boolean;
  error?: string | null;
  onSubmit: (draft: WorkAgentAssignmentDraft) => void;
  onClose: () => void;
}

const MODES: ReadonlyArray<{ value: WorkAssignmentMode; label: string }> = [
  { value: 'assignment', label: 'Assignment (standing thread)' },
  { value: 'follow', label: 'Follow (notifications only)' },
  { value: 'assignee', label: 'Default assignee' },
];

const RIGHTS: WorkAgentRights[] = ['read_only', 'draft', 'submit'];

const NOTIFY_CHANNELS: ReadonlyArray<{ value: WorkNotifyChannel; label: string }> = [
  { value: 'default', label: 'Default notification channel' },
  { value: 'latest_conversation_with_me', label: 'Latest conversation with me' },
  { value: 'dm', label: 'Direct message' },
];

const CUSTOM_ROLE = '__custom__';

export function WorkAgentAssignDialog({
  open,
  targetKind,
  targetId,
  agents = [],
  roles = [],
  threads = [],
  visibleConversationIds,
  initial,
  submitting,
  error,
  onSubmit,
  onClose,
}: WorkAgentAssignDialogProps) {
  const [aiEmployeeId, setAiEmployeeId] = useState(initial?.aiEmployeeId || '');
  const [mode, setMode] = useState<WorkAssignmentMode>(initial?.mode || 'assignment');
  const [role, setRole] = useState(initial?.role || '');
  const [customRole, setCustomRole] = useState('');
  const [rights, setRights] = useState<WorkAgentRights>(initial?.rights || 'draft');
  const [threadKind, setThreadKind] = useState<'default' | 'latest_conversation_with_me' | 'conversation'>(
    initial?.threadTarget?.kind || 'default',
  );
  const [conversationId, setConversationId] = useState(
    initial?.threadTarget?.kind === 'conversation' ? initial.threadTarget.conversationId : '',
  );
  const [instructionPrompt, setInstructionPrompt] = useState(initial?.instructionPrompt || '');
  const [notifyChannel, setNotifyChannel] = useState<WorkNotifyChannel>(
    initial?.notifyChannel || 'default',
  );

  // Reset the form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setAiEmployeeId(initial?.aiEmployeeId || agents[0]?.id || '');
    setMode(initial?.mode || 'assignment');
    setRole(initial?.role || '');
    setCustomRole('');
    setRights(initial?.rights || 'draft');
    setThreadKind(initial?.threadTarget?.kind || 'default');
    setConversationId(
      initial?.threadTarget?.kind === 'conversation' ? initial.threadTarget.conversationId : '',
    );
    setInstructionPrompt(initial?.instructionPrompt || '');
    setNotifyChannel(initial?.notifyChannel || 'default');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const visibleThreads = useMemo(
    () => filterVisibleThreads(threads, visibleConversationIds),
    [threads, visibleConversationIds],
  );

  if (!open) return null;

  const resolvedRole = role === CUSTOM_ROLE ? customRole.trim() : role;
  const canSubmit =
    !submitting &&
    !!aiEmployeeId &&
    (threadKind !== 'conversation' || !!conversationId);

  const submit = () => {
    if (!canSubmit) return;
    const threadTarget: WorkAgentThreadTarget =
      threadKind === 'conversation'
        ? { kind: 'conversation', conversationId }
        : { kind: threadKind };
    onSubmit({
      targetKind,
      targetId,
      aiEmployeeId,
      mode,
      role: resolvedRole || undefined,
      instructionPrompt: instructionPrompt.trim() || undefined,
      rights,
      threadTarget,
      notifyChannel,
    });
  };

  return (
    <div className="nexus-work-assign-dialog" role="dialog" aria-modal="true" aria-label="Assign an agent">
      <div className="nexus-work-assign-dialog__panel">
        <h3 className="nexus-work-assign-dialog__title">Assign an agent</h3>

        <label className="nexus-work-field">
          <span>Agent</span>
          <select value={aiEmployeeId} onChange={(e) => setAiEmployeeId(e.target.value)}>
            <option value="">Select an agent…</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>

        <label className="nexus-work-field">
          <span>Mode</span>
          <select value={mode} onChange={(e) => setMode(e.target.value as WorkAssignmentMode)}>
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>

        <label className="nexus-work-field">
          <span>Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">No specific role</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
            <option value={CUSTOM_ROLE}>Custom role…</option>
          </select>
        </label>
        {role === CUSTOM_ROLE ? (
          <label className="nexus-work-field">
            <span>Custom role name</span>
            <input
              type="text"
              value={customRole}
              onChange={(e) => setCustomRole(e.target.value)}
              placeholder="e.g. Release coordinator"
            />
          </label>
        ) : null}

        <label className="nexus-work-field">
          <span>Rights</span>
          <select value={rights} onChange={(e) => setRights(e.target.value as WorkAgentRights)}>
            {RIGHTS.map((r) => (
              <option key={r} value={r}>
                {rightsLabel(r)}
              </option>
            ))}
          </select>
        </label>

        <label className="nexus-work-field">
          <span>Notify on</span>
          <select
            value={threadKind}
            onChange={(e) =>
              setThreadKind(e.target.value as 'default' | 'latest_conversation_with_me' | 'conversation')
            }
          >
            <option value="default">Default notification channel</option>
            <option value="latest_conversation_with_me">Latest conversation with me</option>
            <option value="conversation">Specific conversation…</option>
          </select>
        </label>
        {threadKind === 'conversation' ? (
          <label className="nexus-work-field">
            <span>Conversation</span>
            <select value={conversationId} onChange={(e) => setConversationId(e.target.value)}>
              <option value="">Select a conversation…</option>
              {visibleThreads.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title || t.id}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="nexus-work-field">
          <span>Notify channel</span>
          <select
            value={notifyChannel}
            onChange={(e) => setNotifyChannel(e.target.value as WorkNotifyChannel)}
          >
            {NOTIFY_CHANNELS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <label className="nexus-work-field">
          <span>Instruction</span>
          <textarea
            rows={3}
            value={instructionPrompt}
            onChange={(e) => setInstructionPrompt(e.target.value)}
            placeholder="What should this agent do on this work?"
          />
        </label>

        {error ? <div className="nexus-work-assign-dialog__error">{error}</div> : null}

        <div className="nexus-work-assign-dialog__actions">
          <button type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={!canSubmit}>
            {submitting ? 'Assigning…' : 'Assign'}
          </button>
        </div>
      </div>
    </div>
  );
}
