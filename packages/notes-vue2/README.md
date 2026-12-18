# @nexus/notes-vue2

Vue 2.7 note editor drawer and floating window for Nexus portals.

```js
import { NoteEditorDrawer } from '@nexus/notes-vue2'
import { createNotesApi } from '@nexus/notes-core'
import '@nexus/notes-vue2/style.css'

const notesApi = createNotesApi(() => commandClient)
```

The drawer accepts `open`, `note-id`, `api`, and an optional `create-task`
callback. It supports floating drag/resize and left/right sidebar pinning.
