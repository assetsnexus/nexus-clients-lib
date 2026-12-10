/**
 * Task detail (React).
 *
 * Presentational: composes the shared badges, visibility picker, comments and
 * history. The host supplies the task and wires the commands.
 */
import { useState } from 'react';
import { priorityLabel, statusLabel, type EditorRefLike, type ProvenanceLike } from '@nexus/work-core';
import { EditorRefBadge, ProvenanceBadge, VisibilityPicker } from './WorkBadges.js';
import { WorkHistory, type WorkHistoryEvent } from './WorkHistory.js';

export interface TaskDetailTask {
  id: string;
  title: string;
  description?: string;
  status?: string;
  priority?: string;
  assignedUserId?: string;
  assignedAiEmployeeId?: string;
  dueDate?: string;
  visibility?: string;
  provenance?: ProvenanceLike | null;
  editorRef?: EditorRefLike | null;
  watchers?: string[];
  links?: Array<{ entityType: string; entityId: string; label?: string }>;
}

export interface TaskCommentRow {
  id: string;
  body: string;
  authorLabel?: string;
  createdAt?: string;
}

export interface TaskDetailProps {
  task: TaskDetailTask;
  comments?: TaskCommentRow[];
  history?: WorkHistoryEvent[];
  onAddComment?: (body: string) => void;
  onSetVisibility?: (visibility: string) => void;
  onWatch?: () => void;
  onUnwatch?: () => void;
}

export function TaskDetail({
  task,
  comments = [],
  history = [],
  onAddComment,
  onSetVisibility,
  onWatch,
  onUnwatch,
}: TaskDetailProps) {
  const [draft, setDraft] = useState('');
  const watching = (task.watchers || []).length > 0;

  const submitComment = () => {
    const body = draft.trim();
    if (!body || !onAddComment) return;
    onAddComment(body);
    setDraft('');
  };

  return (
    <div className="nexus-work-task-detail">
      <header className="nexus-work-task-detail__header">
        <h3 className="nexus-work-task-detail__title">{task.title}</h3>
        <span className={`nexus-work-task-detail__status nexus-work-task-detail__status--${task.status || 'open'}`}>
          {statusLabel(task.status)}
        </span>
        <span className="nexus-work-task-detail__priority">{priorityLabel(task.priority)}</span>
        <ProvenanceBadge provenance={task.provenance} />
        <EditorRefBadge editorRef={task.editorRef} />
      </header>

      {task.description ? (
        <p className="nexus-work-task-detail__description">{task.description}</p>
      ) : null}

      <div className="nexus-work-task-detail__meta">
        {task.assignedUserId || task.assignedAiEmployeeId ? (
          <span className="nexus-work-task-detail__assignee">
            Assigned: {task.assignedAiEmployeeId ? 'agent' : 'member'}
          </span>
        ) : null}
        {task.dueDate ? <span className="nexus-work-task-detail__due">Due {task.dueDate}</span> : null}
        {onSetVisibility ? (
          <VisibilityPicker value={task.visibility as never} onChange={onSetVisibility} />
        ) : null}
        {onWatch || onUnwatch ? (
          <button type="button" onClick={watching ? onUnwatch : onWatch}>
            {watching ? 'Unwatch' : 'Watch'}
          </button>
        ) : null}
      </div>

      {task.links?.length ? (
        <ul className="nexus-work-task-detail__links">
          {task.links.map((l) => (
            <li key={`${l.entityType}:${l.entityId}`}>
              {l.label || `${l.entityType} ${l.entityId}`}
            </li>
          ))}
        </ul>
      ) : null}

      <section className="nexus-work-task-detail__comments">
        <h4>Comments</h4>
        {comments.length === 0 ? (
          <p className="nexus-work-task-detail__empty">No comments yet.</p>
        ) : (
          <ul>
            {comments.map((c) => (
              <li key={c.id} className="nexus-work-task-detail__comment">
                <span className="nexus-work-task-detail__comment-author">{c.authorLabel || 'Member'}</span>
                <span className="nexus-work-task-detail__comment-body">{c.body}</span>
              </li>
            ))}
          </ul>
        )}
        {onAddComment ? (
          <div className="nexus-work-task-detail__add-comment">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              placeholder="Add a comment…"
            />
            <button type="button" onClick={submitComment} disabled={!draft.trim()}>
              Comment
            </button>
          </div>
        ) : null}
      </section>

      <section className="nexus-work-task-detail__history">
        <h4>History</h4>
        <WorkHistory events={history} />
      </section>
    </div>
  );
}
