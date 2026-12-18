import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const dts = `import type { ComponentType } from 'react';
import type { NotesApi, Note } from '@nexus/notes-core';

export interface NoteEditorDrawerProps {
  open: boolean;
  noteId: string | null;
  api: NotesApi;
  createTask?: ((payload: Record<string, unknown>) => Promise<{ task: { id: string } }>) | null;
  windowId?: string;
  onClose?: () => void;
  onSaved?: (note: Note) => void;
}

export declare const NoteEditorDrawer: ComponentType<NoteEditorDrawerProps>;
export declare const NoteWindow: ComponentType<Record<string, unknown>>;
export declare const MarkdownLiveEditor: ComponentType<Record<string, unknown>>;
export declare const MarkdownWordDiff: ComponentType<Record<string, unknown>>;
`
writeFileSync(join(dir, 'index.d.ts'), dts)
writeFileSync(join(dir, 'index.d.cts'), dts)
console.log('wrote dist/index.d.ts')
