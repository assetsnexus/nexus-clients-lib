/**
 * Notes panel (React).
 *
 * Presentational: the host supplies the notes and wires the actions; this
 * renders the knowledge-object annotations (type, lifecycle, priority, tags,
 * agent-facing, visibility) and a "mine" action.
 */
export interface NoteRow {
  id: string;
  title: string;
  noteType?: 'note' | 'knowledge' | 'meta';
  lifecycle?: 'fresh' | 'processed' | 'mined' | 'archived';
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  tags?: string[];
  agentFacing?: boolean;
  visibility?: string;
  body?: string;
}

export interface NotesPanelProps {
  notes: NoteRow[];
  onOpen?: (id: string) => void;
  onMine?: (id: string) => void;
  emptyLabel?: string;
}

export function NotesPanel({ notes, onOpen, onMine, emptyLabel }: NotesPanelProps) {
  if (!notes.length) {
    return <div className="nexus-work-notes nexus-work-notes--empty">{emptyLabel ?? 'No notes'}</div>;
  }
  return (
    <ul className="nexus-work-notes">
      {notes.map((n) => (
        <li key={n.id} className="nexus-work-notes__row">
          <span
            className="nexus-work-notes__title"
            onClick={() => onOpen?.(n.id)}
            style={{ cursor: onOpen ? 'pointer' : undefined }}
          >
            {n.title}
          </span>
          <span className="nexus-work-notes__type">{n.noteType || 'note'}</span>
          <span className={`nexus-work-notes__lifecycle nexus-work-notes__lifecycle--${n.lifecycle || 'fresh'}`}>
            {n.lifecycle || 'fresh'}
          </span>
          <span className="nexus-work-notes__priority">{n.priority || 'normal'}</span>
          {n.agentFacing ? <span className="nexus-work-notes__agent">agent-facing</span> : null}
          {n.tags?.length ? (
            <span className="nexus-work-notes__tags">{n.tags.join(', ')}</span>
          ) : null}
          {onMine && n.lifecycle !== 'mined' ? (
            <button type="button" onClick={() => onMine(n.id)}>
              Mine
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
