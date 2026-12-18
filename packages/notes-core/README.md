# @nexus/notes-core

Framework-agnostic Nexus notes primitives shared by the Vue 2 and React drawers.

- `createNotesApi(getClient)` wraps `anx.notes.*` commands around a host-owned
  command client.
- `renderSafeMarkdown`, `normalizeTaskMarkdown`, `diffWords`, and
  `hasDiffChanges` are the shared markdown/diff helpers.
- Types describe notes, annotations, conflicts, and the API surface.
