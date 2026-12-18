import type { Note, NotesApi, NotesCommandClient } from './types'

function unwrapNote(res: any): Note {
  const obj = res?.responseObject || res?.data || {}
  return obj.note || obj
}

function conflictFrom(res: any) {
  const code = res?.responseObject?.code || res?.errorObjects?.[0]?.code
  if (res?.responseCode !== 409 && code !== 'NOTE_CONFLICT') return null
  const serverNote =
    res?.responseObject?.serverNote ||
    res?.errorObjects?.[0]?.details?.serverNote ||
    null
  return { code: 'NOTE_CONFLICT', serverNote, response: res }
}

function commandError(res: any, fallback: string) {
  const err: any = new Error(res?.errorObjects?.[0]?.message || fallback)
  err.response = res
  return err
}

/**
 * Build the notes command API around a host-owned command client.
 * The host decides how commands are authenticated and transported.
 */
export function createNotesApi(getClient: () => NotesCommandClient): NotesApi {
  async function run(command: string, payload: Record<string, unknown>, label: string) {
    const res = await getClient().executeCommand(command, payload)
    if (res?.responseCode !== 200) throw commandError(res, `${label} failed`)
    return { note: unwrapNote(res), response: res }
  }

  return {
    async listNotes(payload = {}) {
      const res = await getClient().executeCommand('anx.notes.list', { limit: 30, ...payload })
      if (res?.responseCode !== 200) throw commandError(res, 'notes.list failed')
      const obj = res.responseObject || res.data || {}
      return { items: obj.items || obj.notes || [], total: obj.total, response: res }
    },
    async getNote(noteId) {
      const res = await getClient().executeCommand('anx.notes.get', { noteId })
      if (res?.responseCode !== 200) throw commandError(res, 'notes.get failed')
      return { note: unwrapNote(res), response: res }
    },
    async createNote(payload) {
      const res = await getClient().executeCommand('anx.notes.create', payload)
      if (res?.responseCode !== 200) throw commandError(res, 'notes.create failed')
      return { note: unwrapNote(res), response: res }
    },
    async updateNote(payload) {
      const res = await getClient().executeCommand('anx.notes.update', payload)
      const conflict = conflictFrom(res)
      if (conflict) {
        const err: any = new Error(res?.errorObjects?.[0]?.message || 'Note conflict')
        err.code = 'NOTE_CONFLICT'
        err.serverNote = conflict.serverNote
        err.response = res
        throw err
      }
      if (res?.responseCode !== 200) throw commandError(res, 'notes.update failed')
      return { note: unwrapNote(res), response: res }
    },
    setNoteLifecycle: (noteId, lifecycle) => run('anx.notes.set-lifecycle', { noteId, lifecycle }, 'notes.set-lifecycle'),
    setNotePriority: (noteId, priority) => run('anx.notes.set-priority', { noteId, priority }, 'notes.set-priority'),
    setNoteTags: (noteId, tags) => run('anx.notes.set-tags', { noteId, tags }, 'notes.set-tags'),
    setNoteAgentFacing: (noteId, agentFacing) => run('anx.notes.set-agent-facing', { noteId, agentFacing }, 'notes.set-agent-facing'),
    setNoteVisibility: (noteId, visibility) => run('anx.notes.set-visibility', { noteId, visibility }, 'notes.set-visibility'),
    mineNote: (noteId, kind, id) => run('anx.notes.mine', { noteId, kind, id }, 'notes.mine'),
  }
}
