/**
 * Task list (React).
 *
 * Presentational: the host supplies the rows and wires the actions.
 */
import { priorityLabel, statusLabel } from '@nexus/work-core';

export interface TaskListRow {
  id: string;
  title: string;
  status?: string;
  priority?: string;
  assignedUserId?: string;
  assignedAiEmployeeId?: string;
  dueDate?: string;
  identityLabel?: string;
}

export interface TaskListProps {
  tasks: TaskListRow[];
  onOpen?: (id: string) => void;
  emptyLabel?: string;
}

export function TaskList({ tasks, onOpen, emptyLabel }: TaskListProps) {
  if (!tasks.length) {
    return <div className="nexus-work-task-list nexus-work-task-list--empty">{emptyLabel ?? 'No tasks'}</div>;
  }
  return (
    <ul className="nexus-work-task-list">
      {tasks.map((t) => (
        <li
          key={t.id}
          className="nexus-work-task-list__row"
          onClick={() => onOpen?.(t.id)}
          style={{ cursor: onOpen ? 'pointer' : undefined }}
        >
          <span className="nexus-work-task-list__title">{t.title}</span>
          <span className={`nexus-work-task-list__status nexus-work-task-list__status--${t.status || 'open'}`}>
            {statusLabel(t.status)}
          </span>
          <span className="nexus-work-task-list__priority">{priorityLabel(t.priority)}</span>
          {t.identityLabel ? (
            <span className="nexus-work-task-list__identity">{t.identityLabel}</span>
          ) : null}
          {t.dueDate ? <span className="nexus-work-task-list__due">{t.dueDate}</span> : null}
        </li>
      ))}
    </ul>
  );
}
