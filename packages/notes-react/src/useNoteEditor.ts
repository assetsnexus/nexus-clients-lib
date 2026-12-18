import { useCallback, useEffect, useRef, useState } from 'react'
import type { Note, NoteAnnotations, NoteConflict, NotesApi } from '@nexus/notes-core'

const POLL_MS = 5000

const EMPTY_ANNOTATIONS: NoteAnnotations = {
  noteType: 'note',
  lifecycle: 'fresh',
  priority: 'normal',
  tags: '',
  agentFacing: false,
  visibility: 'self',
}

export interface UseNoteEditorOptions {
  open: boolean
  noteId: string | null
  api: NotesApi
  createTask?: ((payload: Record<string, unknown>) => Promise<{ task: { id: string } }>) | null
  onSaved?: (note: Note) => void
}

export function useNoteEditor({
  open,
  noteId,
  api,
  createTask = null,
  onSaved,
}: UseNoteEditorOptions) {
  const [note, setNote] = useState<Note | null>(null)
  const [draft, setDraft] = useState({ title: '', body: '' })
  const [baselineRevision, setBaselineRevision] = useState(1)
  const [baselineTitle, setBaselineTitle] = useState('')
  const [baselineBody, setBaselineBody] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [polling, setPolling] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<NoteConflict | null>(null)
  const [annotations, setAnnotations] = useState<NoteAnnotations>(EMPTY_ANNOTATIONS)
  const [savingAnnotations, setSavingAnnotations] = useState(false)
  const [mining, setMining] = useState(false)
  const pollTimer = useRef<number | null>(null)

  const dirty = draft.title !== baselineTitle || draft.body !== baselineBody

  const applyNote = useCallback((next: Note, keepDraft = false) => {
    setNote(next)
    const revision = typeof next.revision === 'number' ? next.revision : 1
    const title = next.title || ''
    const body = next.body || ''
    setBaselineRevision(revision)
    setBaselineTitle(title)
    setBaselineBody(body)
    setAnnotations({
      noteType: next.noteType || 'note',
      lifecycle: next.lifecycle || 'fresh',
      priority: next.priority || 'normal',
      tags: Array.isArray(next.tags) ? next.tags.join(', ') : '',
      agentFacing: next.agentFacing === true,
      visibility: next.visibility || 'self',
    })
    if (!keepDraft) setDraft({ title, body })
  }, [])

  const resetLocal = useCallback(() => {
    setNote(null)
    setDraft({ title: '', body: '' })
    setBaselineRevision(1)
    setBaselineTitle('')
    setBaselineBody('')
    setLoadError(null)
    setConflict(null)
    setAnnotations(EMPTY_ANNOTATIONS)
  }, [])

  const stopPoll = useCallback(() => {
    if (pollTimer.current != null) {
      window.clearInterval(pollTimer.current)
      pollTimer.current = null
    }
  }, [])

  const pollRemote = useCallback(async () => {
    if (!open || !noteId || saving) return
    setPolling(true)
    try {
      const { note: remote } = await api.getNote(noteId)
      const remoteRev = typeof remote.revision === 'number' ? remote.revision : 1
      if (remoteRev === baselineRevision) {
        if (!dirty) applyNote(remote)
        return
      }
      const remoteChanged =
        (remote.title || '') !== baselineTitle || (remote.body || '') !== baselineBody
      if (!remoteChanged && !dirty) applyNote(remote)
      else if (dirty || remoteChanged) setConflict({ serverNote: remote })
      else applyNote(remote)
    } catch (_) {
      /* poll soft-fail */
    } finally {
      setPolling(false)
    }
  }, [api, applyNote, baselineBody, baselineRevision, baselineTitle, dirty, noteId, open, saving])

  const startPoll = useCallback(() => {
    stopPoll()
    pollTimer.current = window.setInterval(() => {
      void pollRemote()
    }, POLL_MS)
  }, [pollRemote, stopPoll])

  const bootstrap = useCallback(async () => {
    stopPoll()
    setLoadError(null)
    setConflict(null)
    setLoading(true)
    try {
      const { note: loaded } = await api.getNote(noteId as string)
      applyNote(loaded)
      startPoll()
    } catch (e: any) {
      setLoadError(e?.message || 'Failed to load note')
    } finally {
      setLoading(false)
    }
  }, [api, applyNote, noteId, startPoll, stopPoll])

  useEffect(() => {
    if (open && noteId) void bootstrap()
    else {
      stopPoll()
      if (!open) resetLocal()
    }
    return () => stopPoll()
  }, [bootstrap, noteId, open, resetLocal, stopPoll])

  const save = useCallback(
    async (forceOverwrite: boolean) => {
      if (!noteId || !draft.title.trim()) return
      setSaving(true)
      setLoadError(null)
      try {
        const payload: Record<string, unknown> = {
          noteId,
          title: draft.title.trim(),
          body: draft.body || '',
        }
        if (!forceOverwrite) payload.expectedRevision = baselineRevision
        const { note: saved } = await api.updateNote(payload)
        applyNote(saved)
        setConflict(null)
        onSaved?.(saved)
      } catch (e: any) {
        if (e?.code === 'NOTE_CONFLICT' && e.serverNote) setConflict({ serverNote: e.serverNote })
        else setLoadError(e?.message || 'Save failed')
      } finally {
        setSaving(false)
      }
    },
    [api, applyNote, baselineRevision, draft.body, draft.title, noteId, onSaved],
  )

  const discard = useCallback(() => {
    setDraft({ title: baselineTitle, body: baselineBody })
    setConflict(null)
  }, [baselineBody, baselineTitle])

  const saveAnnotations = useCallback(async () => {
    if (!noteId) return
    setSavingAnnotations(true)
    setLoadError(null)
    try {
      await api.setNoteLifecycle(noteId, annotations.lifecycle)
      await api.setNotePriority(noteId, annotations.priority)
      await api.setNoteTags(
        noteId,
        annotations.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      )
      await api.setNoteAgentFacing(noteId, annotations.agentFacing)
      await api.setNoteVisibility(noteId, annotations.visibility)
      const { note: saved } = await api.getNote(noteId)
      applyNote(saved, true)
      onSaved?.(saved)
    } catch (e: any) {
      setLoadError(e?.message || 'Failed to save annotations')
    } finally {
      setSavingAnnotations(false)
    }
  }, [annotations, api, applyNote, noteId, onSaved])

  const mineIntoTarget = useCallback(
    async (kind: string) => {
      if (!noteId) return
      setMining(true)
      setLoadError(null)
      try {
        if (kind === 'task') {
          if (!createTask) return
          const { task } = await createTask({
            title: draft.title.trim() || 'Note',
            description: draft.body || '',
          })
          await api.mineNote(noteId, 'task', task.id)
        }
        const { note: saved } = await api.getNote(noteId)
        applyNote(saved, true)
        onSaved?.(saved)
      } catch (e: any) {
        setLoadError(e?.message || 'Failed to mine the note')
      } finally {
        setMining(false)
      }
    },
    [api, applyNote, createTask, draft.body, draft.title, noteId, onSaved],
  )

  return {
    note,
    draft,
    setDraft,
    dirty,
    baselineRevision,
    loading,
    saving,
    polling,
    loadError,
    conflict,
    setConflict,
    annotations,
    setAnnotations,
    savingAnnotations,
    mining,
    save,
    discard,
    saveAnnotations,
    mineIntoTarget,
    applyNote,
    stopPoll,
  }
}
