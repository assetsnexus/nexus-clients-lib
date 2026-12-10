/**
 * Work history (React).
 *
 * Presentational: the host fetches `anx.work.history.list`; this renders the
 * events with the resolved editor label (never a raw id).
 */
import { editorRefLabel, type EditorRefLike } from '@nexus/work-core';

export interface WorkHistoryEvent {
  id: string;
  action: string;
  editorRef?: EditorRefLike | null;
  createdAt?: string;
  note?: string;
}

export interface WorkHistoryProps {
  events: WorkHistoryEvent[];
  emptyLabel?: string;
}

export function WorkHistory({ events, emptyLabel }: WorkHistoryProps) {
  if (!events.length) {
    return <div className="nexus-work-history nexus-work-history--empty">{emptyLabel ?? 'No history'}</div>;
  }
  return (
    <ul className="nexus-work-history">
      {events.map((e) => (
        <li key={e.id} className="nexus-work-history__row">
          <span className="nexus-work-history__action">{e.action}</span>
          <span className="nexus-work-history__actor">{editorRefLabel(e.editorRef)}</span>
          {e.note ? <span className="nexus-work-history__note">{e.note}</span> : null}
          {e.createdAt ? <span className="nexus-work-history__at">{e.createdAt}</span> : null}
        </li>
      ))}
    </ul>
  );
}
