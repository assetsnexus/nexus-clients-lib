/**
 * Kanban board (React).
 *
 * Presentational: the host supplies the tasks and wires `anx.tasks.bulk-update`;
 * this groups them into columns and computes the drop rank from
 * `@nexus/work-core`.
 */
import { useMemo, useState } from 'react';
import { BOARD_STATUSES, dropRow, groupByStatus, statusLabel } from '@nexus/work-core';

export interface WorkBoardTask {
  id: string;
  title: string;
  status?: string;
  rank?: string | null;
  priority?: string;
  dueDate?: string;
  revision?: number;
  createdAt?: string;
}

export interface WorkBoardDropRow {
  taskId: string;
  status: string;
  rank: string;
  expectedRevision?: number;
}

export interface WorkBoardProps {
  tasks: WorkBoardTask[];
  statuses?: readonly string[];
  onMove?: (row: WorkBoardDropRow) => void;
  onOpen?: (id: string) => void;
  emptyLabel?: string;
}

export function WorkBoard({
  tasks,
  statuses = BOARD_STATUSES,
  onMove,
  onOpen,
  emptyLabel,
}: WorkBoardProps) {
  const columns = useMemo(() => groupByStatus(tasks, statuses), [tasks, statuses]);
  const [dragging, setDragging] = useState<WorkBoardTask | null>(null);

  const drop = (status: string, index?: number) => {
    const task = dragging;
    setDragging(null);
    if (!task || !onMove) return;
    const column = columns[status].filter((t) => t.id !== task.id);
    const at = typeof index === 'number' ? index : column.length;
    onMove(dropRow(task, status, at, column));
  };

  return (
    <div className="nexus-work-board">
      {statuses.map((status) => (
        <div
          key={status}
          className="nexus-work-board__column"
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => drop(status)}
        >
          <div className="nexus-work-board__column-head">
            <span>{statusLabel(status)}</span>
            <span className="nexus-work-board__count">{columns[status].length}</span>
          </div>
          <div className="nexus-work-board__column-body">
            {columns[status].length === 0 ? (
              <div className="nexus-work-board__empty">{emptyLabel ?? 'No tasks'}</div>
            ) : (
              columns[status].map((task, index) => (
                <div
                  key={task.id}
                  className="nexus-work-board__card"
                  draggable
                  onDragStart={() => setDragging(task)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.stopPropagation();
                    drop(status, index);
                  }}
                  onClick={() => onOpen?.(task.id)}
                >
                  <div className="nexus-work-board__card-title">{task.title}</div>
                  <div className="nexus-work-board__card-meta">
                    {task.priority ? (
                      <span className={`nexus-work-board__priority nexus-work-board__priority--${task.priority}`}>
                        {task.priority}
                      </span>
                    ) : null}
                    {task.dueDate ? <span className="nexus-work-board__due">{task.dueDate}</span> : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
