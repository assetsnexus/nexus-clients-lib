<template>
  <body-portal>
    <note-window
      v-if="open"
      ref="window"
      :window-id="windowId"
      :pin-side="pinSide"
    >
        <header class="note-drawer__header" @pointerdown="onHeaderPointerDown">
          <div class="note-drawer__title-row">
            <input
              v-model="draft.title"
              class="form-control form-control-sm note-drawer__title"
              :disabled="saving"
              placeholder="Title"
            />
            <button
              type="button"
              class="btn btn-link btn-sm p-0 note-drawer__pin"
              :title="pinTitle"
              :aria-label="pinTitle"
              @click="togglePin"
            >
              <i class="nc-icon nc-pin" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn btn-link btn-sm p-0 note-drawer__close" @click="close">×</button>
          </div>
          <div class="note-drawer__meta text-muted small">
            <span v-if="note">rev {{ baselineRevision }}</span>
            <span v-if="dirty" class="ml-2">· unsaved</span>
            <span v-if="polling" class="ml-2">· syncing</span>
          </div>
        </header>

        <div v-if="loadError" class="alert alert-danger mx-3 mt-2 mb-0 py-2">{{ loadError }}</div>

        <div v-if="conflict" class="note-drawer__conflict alert alert-warning mx-3 mt-2 mb-0">
          <strong>Remote changes detected</strong>
          <p class="small mb-2">Server revision {{ conflict.serverNote && conflict.serverNote.revision }}. Diff vs your draft:</p>
          <markdown-word-diff
            :old-text="draft.body || ''"
            :new-text="(conflict.serverNote && conflict.serverNote.body) || ''"
          />
          <div class="mt-2 d-flex flex-wrap" style="gap: 6px">
            <button type="button" class="btn btn-sm btn-outline-secondary" @click="loadServer">Load server</button>
            <button type="button" class="btn btn-sm btn-warning" :disabled="saving" @click="overwriteRemote">Overwrite remote</button>
            <button type="button" class="btn btn-sm btn-link" @click="conflict = null">Dismiss</button>
          </div>
        </div>

        <div class="note-drawer__body">
          <markdown-live-editor v-model="draft.body" :disabled="saving || loading" :rows="16" />
        </div>

        <div v-if="note" class="note-drawer__annotations px-3 pb-2">
          <div class="small text-muted mb-1">Annotations</div>
          <div class="form-row">
            <div class="col-6 mb-1">
              <label class="small mb-0">Type</label>
              <select v-model="annotations.noteType" class="form-control form-control-sm" :disabled="savingAnnotations">
                <option value="note">Note</option>
                <option value="knowledge">Knowledge</option>
                <option value="meta">Meta</option>
              </select>
            </div>
            <div class="col-6 mb-1">
              <label class="small mb-0">Lifecycle</label>
              <select v-model="annotations.lifecycle" class="form-control form-control-sm" :disabled="savingAnnotations">
                <option value="fresh">Fresh</option>
                <option value="processed">Processed</option>
                <option value="mined">Mined</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div class="col-6 mb-1">
              <label class="small mb-0">Priority</label>
              <select v-model="annotations.priority" class="form-control form-control-sm" :disabled="savingAnnotations">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div class="col-6 mb-1">
              <label class="small mb-0">Visibility</label>
              <select v-model="annotations.visibility" class="form-control form-control-sm" :disabled="savingAnnotations">
                <option value="self">Only me</option>
                <option value="as_task">As task</option>
                <option value="org_internal">Org members</option>
                <option value="shared_orgs">Org + shared orgs</option>
                <option value="public">Public</option>
              </select>
            </div>
            <div class="col-12 mb-1">
              <label class="small mb-0">Tags</label>
              <input v-model="annotations.tags" class="form-control form-control-sm" placeholder="comma, separated" :disabled="savingAnnotations" />
            </div>
            <div class="col-12 mb-1">
              <label class="small mb-0 d-flex align-items-center">
                <input v-model="annotations.agentFacing" type="checkbox" class="mr-1" :disabled="savingAnnotations" />
                Agent-facing (agents may use this note in memory search)
              </label>
            </div>
          </div>
          <div class="d-flex flex-wrap" style="gap: 6px">
            <button type="button" class="btn btn-sm btn-outline-primary" :disabled="savingAnnotations" @click="saveAnnotations">
              {{ savingAnnotations ? 'Saving…' : 'Save annotations' }}
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-secondary"
              :disabled="mining || annotations.lifecycle === 'mined'"
              @click="mineIntoTarget('task')"
            >{{ mining ? 'Mining…' : 'Mine into task' }}</button>
          </div>
        </div>

        <div v-if="note && (note.links || []).length" class="note-drawer__links px-3 pb-2">
          <div class="small text-muted mb-1">Links</div>
          <a
            v-for="(l, i) in note.links"
            :key="i"
            href="#"
            class="d-block small"
            @click.prevent="openEntityLink(l)"
          >{{ l.label || `${l.entityType}:${l.entityId}` }}</a>
        </div>

        <footer class="note-drawer__footer">
          <button type="button" class="btn btn-sm btn-link" :disabled="saving" @click="discard">Discard</button>
          <button type="button" class="btn btn-sm btn-primary" :disabled="saving || !dirty || !draft.title.trim()" @click="save(false)">
            {{ saving ? 'Saving…' : 'Save' }}
          </button>
        </footer>
    </note-window>
  </body-portal>
</template>

<script>
import BodyPortal from './BodyPortal.vue'
import NoteWindow from './NoteWindow.vue'
import MarkdownLiveEditor from './MarkdownLiveEditor.vue'
import MarkdownWordDiff from './MarkdownWordDiff.vue'

const POLL_MS = 5000

export default {
  name: 'NoteEditorDrawer',
  components: { BodyPortal, NoteWindow, MarkdownLiveEditor, MarkdownWordDiff },
  props: {
    open: { type: Boolean, default: false },
    noteId: { type: String, default: null },
    api: { type: Object, required: true },
    createTask: { type: Function, default: null },
  },
  data() {
    return {
      note: null,
      draft: { title: '', body: '' },
      baselineRevision: 1,
      baselineTitle: '',
      baselineBody: '',
      loading: false,
      saving: false,
      polling: false,
      loadError: null,
      conflict: null,
      pollTimer: null,
      annotations: { noteType: 'note', lifecycle: 'fresh', priority: 'normal', tags: '', agentFacing: false, visibility: 'self' },
      savingAnnotations: false,
      mining: false,
      pinSide: 'none',
    }
  },
  computed: {
    dirty() {
      return this.draft.title !== this.baselineTitle || this.draft.body !== this.baselineBody
    },
    windowId() {
      return 'note-editor'
    },
    pinTitle() {
      return this.pinSide === 'none' ? 'Pin to sidebar' : 'Unpin from sidebar'
    },
  },
  watch: {
    open(val) {
      if (val && this.noteId) {
        this.bootstrap()
      } else {
        this.stopPoll()
        if (!val) this.resetLocal()
      }
    },
    noteId(val) {
      if (this.open && val) this.bootstrap()
    },
  },
  beforeDestroy() {
    this.stopPoll()
  },
  methods: {
    resetLocal() {
      this.note = null
      this.draft = { title: '', body: '' }
      this.baselineRevision = 1
      this.baselineTitle = ''
      this.baselineBody = ''
      this.loadError = null
      this.conflict = null
    },
    applyNote(note, { keepDraft = false } = {}) {
      this.note = note
      this.baselineRevision = typeof note.revision === 'number' ? note.revision : 1
      this.baselineTitle = note.title || ''
      this.baselineBody = note.body || ''
      this.annotations = {
        noteType: note.noteType || 'note',
        lifecycle: note.lifecycle || 'fresh',
        priority: note.priority || 'normal',
        tags: Array.isArray(note.tags) ? note.tags.join(', ') : '',
        agentFacing: note.agentFacing === true,
        visibility: note.visibility || 'self',
      }
      if (!keepDraft) {
        this.draft = { title: this.baselineTitle, body: this.baselineBody }
      }
    },
    async bootstrap() {
      this.stopPoll()
      this.loadError = null
      this.conflict = null
      this.loading = true
      try {
        const { note } = await this.api.getNote(this.noteId)
        this.applyNote(note)
        this.startPoll()
      } catch (e) {
        this.loadError = e.message || 'Failed to load note'
      } finally {
        this.loading = false
      }
    },
    startPoll() {
      this.stopPoll()
      this.pollTimer = setInterval(() => this.pollRemote(), POLL_MS)
    },
    stopPoll() {
      if (this.pollTimer) {
        clearInterval(this.pollTimer)
        this.pollTimer = null
      }
    },
    async pollRemote() {
      if (!this.open || !this.noteId || this.saving) return
      this.polling = true
      try {
        const { note } = await this.api.getNote(this.noteId)
        const remoteRev = typeof note.revision === 'number' ? note.revision : 1
        if (remoteRev === this.baselineRevision) {
          // Still same revision — if we have no local dirty state, refresh baseline content quietly.
          if (!this.dirty) this.applyNote(note)
          return
        }
        const remoteChanged =
          (note.title || '') !== this.baselineTitle || (note.body || '') !== this.baselineBody
        if (!remoteChanged && !this.dirty) {
          this.applyNote(note)
          return
        }
        if (this.dirty || remoteChanged) {
          this.conflict = { serverNote: note }
        } else {
          this.applyNote(note)
        }
      } catch (_) {
        /* poll soft-fail */
      } finally {
        this.polling = false
      }
    },
    loadServer() {
      if (!this.conflict?.serverNote) return
      this.applyNote(this.conflict.serverNote)
      this.conflict = null
    },
    async overwriteRemote() {
      await this.save(true)
    },
    async save(forceOverwrite) {
      if (!this.noteId || !this.draft.title.trim()) return
      this.saving = true
      this.loadError = null
      try {
        const payload = {
          noteId: this.noteId,
          title: this.draft.title.trim(),
          body: this.draft.body || '',
        }
        if (!forceOverwrite) payload.expectedRevision = this.baselineRevision
        const { note } = await this.api.updateNote(payload)
        this.applyNote(note)
        this.conflict = null
        this.$emit('saved', note)
      } catch (e) {
        if (e.code === 'NOTE_CONFLICT' && e.serverNote) {
          this.conflict = { serverNote: e.serverNote }
        } else {
          this.loadError = e.message || 'Save failed'
        }
      } finally {
        this.saving = false
      }
    },
    discard() {
      this.draft = { title: this.baselineTitle, body: this.baselineBody }
      this.conflict = null
    },
    async saveAnnotations() {
      if (!this.noteId) return
      this.savingAnnotations = true
      this.loadError = null
      try {
        const a = this.annotations
        await this.api.setNoteLifecycle(this.noteId, a.lifecycle)
        await this.api.setNotePriority(this.noteId, a.priority)
        await this.api.setNoteTags(
          this.noteId,
          a.tags.split(',').map((t) => t.trim()).filter(Boolean),
        )
        await this.api.setNoteAgentFacing(this.noteId, a.agentFacing)
        await this.api.setNoteVisibility(this.noteId, a.visibility)
        const { note } = await this.api.getNote(this.noteId)
        this.applyNote(note, { keepDraft: true })
        this.$emit('saved', note)
      } catch (e) {
        this.loadError = e.message || 'Failed to save annotations'
      } finally {
        this.savingAnnotations = false
      }
    },
    async mineIntoTarget(kind) {
      if (!this.noteId) return
      this.mining = true
      this.loadError = null
      try {
        if (kind === 'task') {
          if (!this.createTask) return
          const { task } = await this.createTask({
            title: this.draft.title.trim() || 'Note',
            description: this.draft.body || '',
          })
          await this.api.mineNote(this.noteId, 'task', task.id)
        }
        const { note } = await this.api.getNote(this.noteId)
        this.applyNote(note, { keepDraft: true })
        this.$emit('saved', note)
      } catch (e) {
        this.loadError = e.message || 'Failed to mine the note'
      } finally {
        this.mining = false
      }
    },
    onHeaderPointerDown(ev) {
      const win = this.$refs.window
      if (win && typeof win.onHeaderDragStart === 'function') {
        win.onHeaderDragStart(ev)
      }
    },
    togglePin() {
      const next = this.pinSide === 'right' ? 'left' : (this.pinSide === 'left' ? 'none' : 'right')
      this.pinSide = next
    },
    close() {
      this.stopPoll()
      this.$emit('close')
      this.$emit('update:open', false)
    },
    openEntityLink(l) {
      const map = {
        'crm.lead': `/sp/crm/leads/${l.entityId}`,
        'tasks.task': `/sp/tasks`,
        'crm.project': `/sp/crm/projects/${l.entityId}`,
      }
      const path = map[l.entityType]
      if (path) {
        this.$router.push(path).catch(() => {})
        this.close()
      }
    },
  },
}
</script>

<style scoped>
.note-drawer__header {
  padding: 12px 14px 8px;
  border-bottom: 1px solid #eee;
  cursor: move;
}
.note-drawer__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.note-drawer__title {
  font-weight: 600;
  font-size: 15px;
  cursor: text;
}
.note-drawer__pin {
  font-size: 16px;
  line-height: 1;
  color: #666;
  cursor: pointer;
}
.note-drawer__close {
  font-size: 22px;
  line-height: 1;
  color: #666;
  cursor: pointer;
}
.note-drawer__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px 14px;
}
.note-drawer__footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid #eee;
}
.note-drawer__conflict {
  font-size: 13px;
}
</style>
