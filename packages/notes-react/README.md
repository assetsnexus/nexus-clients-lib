# @nexus/notes-react

React note editor drawer and floating window for Nexus apps.

```tsx
import { NoteEditorDrawer } from '@nexus/notes-react'
import { createNotesApi } from '@nexus/notes-core'
import '@nexus/notes-react/style.css'

const notesApi = createNotesApi(() => commandClient)

<NoteEditorDrawer open={open} noteId={noteId} api={notesApi} onClose={close} />
```

The drawer supports floating drag/resize and left/right sidebar pinning.
