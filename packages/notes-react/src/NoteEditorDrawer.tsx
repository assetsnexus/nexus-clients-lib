import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Note, NoteLink, NotesApi } from '@nexus/notes-core'
import { NoteWindow } from './NoteWindow'
import { MarkdownLiveEditor } from './MarkdownLiveEditor'
import { NoteEditorHeader } from './NoteEditorHeader'
import { NoteEditorAnnotations } from './NoteEditorAnnotations'
import { NoteEditorConflict } from './NoteEditorConflict'
import { NoteEditorLinks } from './NoteEditorLinks'
import { NoteEditorFooter } from './NoteEditorFooter'
import { useNoteEditor } from './useNoteEditor'

export interface NoteEditorDrawerProps {
  open: boolean
  noteId: string | null
  api: NotesApi
  createTask?: ((payload: Record<string, unknown>) => Promise<{ task: { id: string } }>) | null
  windowId?: string
  onClose?: () => void
  onSaved?: (note: Note) => void
}

export function NoteEditorDrawer({
  open,
  noteId,
  api,
  createTask = null,
  windowId = 'note-editor',
  onClose,
  onSaved,
}: NoteEditorDrawerProps) {
  const editor = useNoteEditor({ open, noteId, api, createTask, onSaved })
  const [pinSide, setPinSide] = useState<'none' | 'left' | 'right'>('none')

  const togglePin = useCallback(() => {
    setPinSide((prev) => (prev === 'right' ? 'left' : prev === 'left' ? 'none' : 'right'))
  }, [])

  const close = useCallback(() => {
    editor.stopPoll()
    onClose?.()
  }, [editor, onClose])

  const openEntityLink = useCallback(
    (link: NoteLink) => {
      const map: Record<string, string> = {
        'crm.lead': `/sp/crm/leads/${link.entityId}`,
        'tasks.task': '/sp/tasks',
        'crm.project': `/sp/crm/projects/${link.entityId}`,
      }
      const path = map[link.entityType]
      if (path && typeof window !== 'undefined') {
        window.location.assign(path)
        close()
      }
    },
    [close],
  )

  if (!open || typeof document === 'undefined') return null

  const header = (
    <NoteEditorHeader
      title={editor.draft.title}
      saving={editor.saving}
      dirty={editor.dirty}
      polling={editor.polling}
      hasNote={!!editor.note}
      revision={editor.baselineRevision}
      pinSide={pinSide}
      onTitleChange={(title) => editor.setDraft((prev) => ({ ...prev, title }))}
      onTogglePin={togglePin}
      onClose={close}
    />
  )

  return createPortal(
    <NoteWindow windowId={windowId} pinSide={pinSide} header={header}>
      {editor.loadError ? (
        <div className="alert alert-danger mx-3 mt-2 mb-0 py-2">{editor.loadError}</div>
      ) : null}
      {editor.conflict ? (
        <NoteEditorConflict
          conflict={editor.conflict}
          draftBody={editor.draft.body}
          saving={editor.saving}
          onLoadServer={() => {
            if (editor.conflict?.serverNote) editor.applyNote(editor.conflict.serverNote)
            editor.setConflict(null)
          }}
          onOverwrite={() => void editor.save(true)}
          onDismiss={() => editor.setConflict(null)}
        />
      ) : null}
      <div className="note-drawer__body">
        <MarkdownLiveEditor
          value={editor.draft.body}
          onChange={(body) => editor.setDraft((prev) => ({ ...prev, body }))}
          disabled={editor.saving || editor.loading}
          rows={16}
        />
      </div>
      {editor.note ? (
        <NoteEditorAnnotations
          annotations={editor.annotations}
          disabled={editor.savingAnnotations}
          mining={editor.mining}
          onChange={(patch) => editor.setAnnotations((prev) => ({ ...prev, ...patch }))}
          onSave={() => void editor.saveAnnotations()}
          onMine={() => void editor.mineIntoTarget('task')}
        />
      ) : null}
      {editor.note && Array.isArray(editor.note.links) && editor.note.links.length ? (
        <NoteEditorLinks links={editor.note.links} onOpen={openEntityLink} />
      ) : null}
      <NoteEditorFooter
        saving={editor.saving}
        dirty={editor.dirty}
        title={editor.draft.title}
        onDiscard={editor.discard}
        onSave={() => void editor.save(false)}
      />
    </NoteWindow>,
    document.body,
  )
}
