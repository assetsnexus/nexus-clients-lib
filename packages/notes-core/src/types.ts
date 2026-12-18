export interface NoteLink {
  entityType: string
  entityId: string
  label?: string
  role?: string
}

export interface Note {
  id?: string
  _id?: string
  noteId?: string
  title: string
  body: string
  revision?: number
  noteType?: string
  lifecycle?: string
  priority?: string
  tags?: string[]
  agentFacing?: boolean
  visibility?: string
  links?: NoteLink[]
  scope?: string
  [key: string]: unknown
}

export interface NoteAnnotations {
  noteType: string
  lifecycle: string
  priority: string
  tags: string
  agentFacing: boolean
  visibility: string
}

export interface NoteConflict {
  serverNote: Note | null
}

export interface NotesCommandClient {
  executeCommand(command: string, payload?: Record<string, unknown>): Promise<any>
}

export interface NotesApi {
  listNotes(payload?: Record<string, unknown>): Promise<{ items: Note[]; total?: number; response: any }>
  getNote(noteId: string): Promise<{ note: Note; response: any }>
  createNote(payload: Record<string, unknown>): Promise<{ note: Note; response: any }>
  updateNote(payload: Record<string, unknown>): Promise<{ note: Note; response: any }>
  setNoteLifecycle(noteId: string, lifecycle: string): Promise<{ note: Note; response: any }>
  setNotePriority(noteId: string, priority: string): Promise<{ note: Note; response: any }>
  setNoteTags(noteId: string, tags: string[]): Promise<{ note: Note; response: any }>
  setNoteAgentFacing(noteId: string, agentFacing: boolean): Promise<{ note: Note; response: any }>
  setNoteVisibility(noteId: string, visibility: string): Promise<{ note: Note; response: any }>
  mineNote(noteId: string, kind: string, id: string): Promise<{ note: Note; response: any }>
}
