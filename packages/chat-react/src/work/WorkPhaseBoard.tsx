/**
 * Phase board (React).
 *
 * Columns = planning phases (+ an Unassigned bucket). Drag-drop moves a task to
 * a phase and reorders within one, computing the drop rank from
 * `@nexus/work-core`. The host wires `anx.tasks.bulk-update`.
 */
import { useMemo, useState } from 'react';
import {
  dropRowToPhase,
  groupByPhase,
  type BoardPhaseLike,
  type PhaseDropRow,
} from '@nexus/work-core';

export interface WorkPhaseBoardTask {
  id: string;
  title: string;
  phaseId?: string | null;
  rank?: string | null;
  status?: string;
  priority?: string;
  revision?: number;
  createdAt?: string;
}

export interface WorkPhaseBoardProps {
  tasks: WorkPhaseBoardTask[];
  phases: BoardPhaseLike[];
  onMove?: (row: PhaseDropRow) => void;
  onOpen?: (id: string) => void;
  emptyLabel?: string;
}

const UNASSIGNED = '__unassigned__';

export function WorkPhaseBoard({ tasks, phases, onMove, onOpen, emptyLabel }: WorkPhaseBoardProps) {
  const grouped = useMemo(() => groupByPhase(tasks, phases), [tasks, phases]);
  const [dragging, setDragging] = useState<WorkPhaseBoardTask | null>(null);

  const drop = (phaseId: string | null, index?: number) => {
    const task = dragging;
    setDragging(null);
    if (!task || !onMove) return;
    const column =
      (phaseId ? grouped.phases.find((p) => p.id === phaseId)?.tasks : grouped.unassigned) || [];
    const without = column.filter((t) => t.id !== task.id);
    const at = typeof index === 'number' ? index : without.length;
    onMove(dropRowToPhase(task, phaseId, at, without));
  };

  const columns = [
    ...grouped.phases.map((p) => ({ id: p.id, name: p.name, tasks: p.tasks })),
    { id: UNASSIGNED, name: 'Unassigned', tasks: grouped.unassigned },
  ];

  return (
    <div className="nexus-work-phase-board">
      {columns.map((col) => {
        const phaseId = col.id === UNASSIGNED ? null : col.id;
        return (
          <div
            key={col.id}
            className="nexus-work-phase-board__column"
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => drop(phaseId)}
          >
            <div className="nexus-work-phase-board__head">
              <span>{col.name}</span>
              <span className="nexus-work-phase-board__count">{col.tasks.length}</span>
            </div>
            <div className="nexus-work-phase-board__body">
              {col.tasks.length === 0 ? (
                <div className="nexus-work-phase-board__empty">{emptyLabel ?? 'No tasks'}</div>
              ) : (
                col.tasks.map((task, index) => (
                  <div
                    key={task.id}
                    className="nexus-work-phase-board__card"
                    draggable
                    onDragStart={() => setDragging(task)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.stopPropagation();
                      drop(phaseId, index);
                    }}
                    onClick={() => onOpen?.(task.id)}
                  >
                    <div className="nexus-work-phase-board__card-title">{task.title}</div>
                    {task.status ? (
                      <span className="nexus-work-phase-board__status">{task.status}</span>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
