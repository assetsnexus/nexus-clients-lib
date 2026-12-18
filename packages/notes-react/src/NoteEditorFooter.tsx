
export interface NoteEditorFooterProps {
  saving: boolean
  dirty: boolean
  title: string
  onDiscard: () => void
  onSave: () => void
}

export function NoteEditorFooter({
  saving,
  dirty,
  title,
  onDiscard,
  onSave,
}: NoteEditorFooterProps) {
  return (
    <footer className="note-drawer__footer">
      <button type="button" className="btn btn-sm btn-link" disabled={saving} onClick={onDiscard}>
        Discard
      </button>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        disabled={saving || !dirty || !title.trim()}
        onClick={onSave}
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
    </footer>
  )
}
