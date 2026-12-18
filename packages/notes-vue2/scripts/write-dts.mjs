import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const dts = `import type { VueConstructor } from 'vue';
export declare const NoteEditorDrawer: VueConstructor;
export declare const NoteWindow: VueConstructor;
export declare const MarkdownLiveEditor: VueConstructor;
export declare const MarkdownWordDiff: VueConstructor;
export declare const BodyPortal: VueConstructor;
`
writeFileSync(join(dir, 'index.d.ts'), dts)
writeFileSync(join(dir, 'index.d.cts'), dts)
console.log('wrote dist/index.d.ts')
