import type { NoteConflict } from '@nexus/notes-core'
import { MarkdownWordDiff } from './MarkdownWordDiff'

export interface NoteEditorConflictProps {
  conflict: NoteConflict
  draftBody: string
  saving: boolean
  onLoadServer: () => void
  onOverwrite: () => void
  onDismiss: () => void
}

export function NoteEditorConflict({
  conflict,
  draftBody,
  saving,
  onLoadServer,
  onOverwrite,
  onDismiss,
}: NoteEditorConflictProps) {
  return (
    <div className="note-drawer__conflict alert alert-warning mx-3 mt-2 mb-0">
      <strong>Remote changes detected</strong>
      <p className="small mb-2">
        Server revision {conflict.serverNote?.revision}. Diff vs your draft:
      </p>
      <MarkdownWordDiff oldText={draftBody || ''} newText={conflict.serverNote?.body || ''} />
      <div className="mt-2 d-flex flex-wrap" style={{ gap: 6 }}>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={onLoadServer}>
          Load server
        </button>
        <button type="button" className="btn btn-sm btn-warning" disabled={saving} onClick={onOverwrite}>
          Overwrite remote
        </button>
        <button type="button" className="btn btn-sm btn-link" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  )
}
