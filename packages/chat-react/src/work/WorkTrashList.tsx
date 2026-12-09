/**
 * Work trash list (React).
 *
 * Presentational: the host fetches the rows and wires the commands; this renders
 * the trash view from `@nexus/work-core` (identity badge, restore/purge
 * affordances). No network calls, so it works in the portal, the Nexus app and
 * the desktop app.
 */
import { useMemo } from 'react';
import { buildTrashView, type WorkActor, type WorkRowLike } from '@nexus/work-core';

export interface WorkTrashListProps {
  rows: WorkRowLike[];
  actor: WorkActor;
  orgName?: string;
  onRestore?: (id: string) => void;
  onPurge?: (id: string) => void;
  emptyLabel?: string;
}

export function WorkTrashList({
  rows,
  actor,
  orgName,
  onRestore,
  onPurge,
  emptyLabel,
}: WorkTrashListProps) {
  const view = useMemo(() => buildTrashView(rows, actor, orgName), [rows, actor, orgName]);

  if (!view.items.length) {
    return (
      <div className="nexus-work-trash nexus-work-trash--empty">
        {emptyLabel ?? 'Trash is empty'}
      </div>
    );
  }

  return (
    <ul className="nexus-work-trash">
      {view.items.map((row) => (
        <li key={row.id} className="nexus-work-trash__row">
          <span className="nexus-work-trash__label">{row.label}</span>
          <span className="nexus-work-trash__badge">{row.identityBadge}</span>
          {row.canRestore && onRestore ? (
            <button type="button" onClick={() => onRestore(row.id)}>
              Restore
            </button>
          ) : null}
          {row.canPurge && onPurge ? (
            <button type="button" onClick={() => onPurge(row.id)}>
              Delete forever
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
