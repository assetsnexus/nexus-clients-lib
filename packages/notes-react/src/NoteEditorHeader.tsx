
export interface NoteEditorHeaderProps {
  title: string
  saving: boolean
  dirty: boolean
  polling: boolean
  hasNote: boolean
  revision: number
  pinSide: 'none' | 'left' | 'right'
  onTitleChange: (title: string) => void
  onTogglePin: () => void
  onClose: () => void
}

export function NoteEditorHeader({
  title,
  saving,
  dirty,
  polling,
  hasNote,
  revision,
  pinSide,
  onTitleChange,
  onTogglePin,
  onClose,
}: NoteEditorHeaderProps) {
  const pinTitle = pinSide === 'none' ? 'Pin to sidebar' : 'Unpin from sidebar'
  return (
    <header className="note-drawer__header">
      <div className="note-drawer__title-row">
        <input
          className="form-control form-control-sm note-drawer__title"
          value={title}
          disabled={saving}
          placeholder="Title"
          onChange={(e) => onTitleChange(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-link btn-sm p-0 note-drawer__pin"
          title={pinTitle}
          aria-label={pinTitle}
          onClick={onTogglePin}
        >
          <i className="nc-icon nc-pin" aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-link btn-sm p-0 note-drawer__close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="note-drawer__meta text-muted small">
        {hasNote ? <span>rev {revision}</span> : null}
        {dirty ? <span className="ml-2">· unsaved</span> : null}
        {polling ? <span className="ml-2">· syncing</span> : null}
      </div>
    </header>
  )
}
