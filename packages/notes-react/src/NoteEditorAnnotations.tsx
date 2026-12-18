import type { NoteAnnotations } from '@nexus/notes-core'

export interface NoteEditorAnnotationsProps {
  annotations: NoteAnnotations
  disabled: boolean
  mining: boolean
  onChange: (patch: Partial<NoteAnnotations>) => void
  onSave: () => void
  onMine: () => void
}

export function NoteEditorAnnotations({
  annotations,
  disabled,
  mining,
  onChange,
  onSave,
  onMine,
}: NoteEditorAnnotationsProps) {
  return (
    <div className="note-drawer__annotations px-3 pb-2">
      <div className="small text-muted mb-1">Annotations</div>
      <div className="form-row">
        <div className="col-6 mb-1">
          <label className="small mb-0">Type</label>
          <select
            className="form-control form-control-sm"
            value={annotations.noteType}
            disabled={disabled}
            onChange={(e) => onChange({ noteType: e.target.value })}
          >
            <option value="note">Note</option>
            <option value="knowledge">Knowledge</option>
            <option value="meta">Meta</option>
          </select>
        </div>
        <div className="col-6 mb-1">
          <label className="small mb-0">Lifecycle</label>
          <select
            className="form-control form-control-sm"
            value={annotations.lifecycle}
            disabled={disabled}
            onChange={(e) => onChange({ lifecycle: e.target.value })}
          >
            <option value="fresh">Fresh</option>
            <option value="processed">Processed</option>
            <option value="mined">Mined</option>
            <option value="archived">Archived</option>
          </select>
        </div>
        <div className="col-6 mb-1">
          <label className="small mb-0">Priority</label>
          <select
            className="form-control form-control-sm"
            value={annotations.priority}
            disabled={disabled}
            onChange={(e) => onChange({ priority: e.target.value })}
          >
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>
        <div className="col-6 mb-1">
          <label className="small mb-0">Visibility</label>
          <select
            className="form-control form-control-sm"
            value={annotations.visibility}
            disabled={disabled}
            onChange={(e) => onChange({ visibility: e.target.value })}
          >
            <option value="self">Only me</option>
            <option value="as_task">As task</option>
            <option value="org_internal">Org members</option>
            <option value="shared_orgs">Org + shared orgs</option>
            <option value="public">Public</option>
          </select>
        </div>
        <div className="col-12 mb-1">
          <label className="small mb-0">Tags</label>
          <input
            className="form-control form-control-sm"
            value={annotations.tags}
            placeholder="comma, separated"
            disabled={disabled}
            onChange={(e) => onChange({ tags: e.target.value })}
          />
        </div>
        <div className="col-12 mb-1">
          <label className="small mb-0 d-flex align-items-center">
            <input
              type="checkbox"
              className="mr-1"
              checked={annotations.agentFacing}
              disabled={disabled}
              onChange={(e) => onChange({ agentFacing: e.target.checked })}
            />
            Agent-facing (agents may use this note in memory search)
          </label>
        </div>
      </div>
      <div className="d-flex flex-wrap" style={{ gap: 6 }}>
        <button
          type="button"
          className="btn btn-sm btn-outline-primary"
          disabled={disabled}
          onClick={onSave}
        >
          {disabled ? 'Saving…' : 'Save annotations'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          disabled={mining || annotations.lifecycle === 'mined'}
          onClick={onMine}
        >
          {mining ? 'Mining…' : 'Mine into task'}
        </button>
      </div>
    </div>
  )
}
