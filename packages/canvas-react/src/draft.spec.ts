import { describe, expect, it } from 'vitest';
import type { LoadedCanvas } from '@nexus/canvas';
import {
  applyDraftEdit,
  applyEditsToText,
  createCanvasDraft,
  draftSavePayload,
  markDraftSaved,
} from './draft.js';

const markdown: LoadedCanvas = {
  kind: 'markdown',
  name: 'notes.canvas.md',
  content: 'hello world',
  truncated: false,
  file: { fileId: 'f1', name: 'notes.canvas.md', revisionNo: 2, sha256: 'sha-base' },
};

const miniApp: LoadedCanvas = {
  kind: 'mini-app',
  name: 'Board',
  folderId: 'fold1',
  workspaceId: 'w1',
  manifest: { version: 1, name: 'Board', entry: 'index.html' },
  fileIds: { 'manifest.json': 'm1', 'index.html': 'h1', 'styles.css': 'c1', 'app.js': 'j1' },
  html: '<main></main>',
  css: 'body{}',
  js: 'console.log(1)',
  files: [
    { fileId: 'h1', name: 'index.html', revisionNo: 4 },
    { fileId: 'c1', name: 'styles.css', revisionNo: 4 },
    { fileId: 'j1', name: 'app.js', revisionNo: 4 },
  ],
  revisionNo: 4,
};

describe('applyEditsToText', () => {
  it('applies non-overlapping edits bottom-up', () => {
    const result = applyEditsToText('aaa bbb ccc', [
      { start: 0, end: 3, content: 'AAA' },
      { start: 8, end: 11, content: 'CCC' },
    ]);
    expect(result).toEqual({ ok: true, text: 'AAA bbb CCC' });
  });

  it('rejects overlaps and out-of-range edits', () => {
    expect(applyEditsToText('abc', [
      { start: 0, end: 2, content: 'x' },
      { start: 1, end: 3, content: 'y' },
    ])).toEqual({ ok: false, error: 'edits overlap' });
    expect(applyEditsToText('abc', [{ start: 0, end: 9, content: 'x' }])).toMatchObject({ ok: false });
  });
});

describe('createCanvasDraft', () => {
  it('creates a markdown draft from the loaded document', () => {
    const draft = createCanvasDraft(markdown);
    expect(draft.kind).toBe('markdown');
    expect(draft.files.markdown).toMatchObject({
      fileId: 'f1',
      text: 'hello world',
      baseText: 'hello world',
      revisionNo: 2,
      sha256: 'sha-base',
    });
    expect(draft.dirty).toEqual([]);
  });

  it('creates mini-app slots with their file ids', () => {
    const draft = createCanvasDraft(miniApp);
    expect(draft.files.html).toMatchObject({ fileId: 'h1', text: '<main></main>' });
    expect(draft.files.css).toMatchObject({ fileId: 'c1', text: 'body{}' });
    expect(draft.files.js).toMatchObject({ fileId: 'j1', text: 'console.log(1)' });
  });
});

describe('applyDraftEdit', () => {
  it('applies a markdown edit live and marks it dirty', () => {
    const draft = createCanvasDraft(markdown);
    const { draft: next, result } = applyDraftEdit(draft, {
      edits: [{ start: 6, end: 11, content: 'canvas' }],
    });
    expect(result).toEqual({ ok: true, slot: 'markdown', changed: true });
    expect(next.files.markdown.text).toBe('hello canvas');
    expect(next.dirty).toEqual(['markdown']);
  });

  it('targets the requested mini-app file', () => {
    const draft = createCanvasDraft(miniApp);
    const { draft: next, result } = applyDraftEdit(draft, {
      fileId: 'j1',
      edits: [{ start: 0, end: 14, content: 'console.log(2)' }],
    });
    expect(result).toMatchObject({ ok: true, slot: 'js' });
    expect(next.files.js.text).toBe('console.log(2)');
    expect(next.files.html.text).toBe('<main></main>');
  });

  it('reports an unknown file', () => {
    const draft = createCanvasDraft(miniApp);
    expect(applyDraftEdit(draft, { fileId: 'zzz', edits: [{ start: 0, end: 0, content: 'x' }] }).result).toMatchObject({
      ok: false,
    });
  });

  it('replaces the whole file when content is supplied', () => {
    const draft = createCanvasDraft(markdown);
    const { draft: next, result } = applyDraftEdit(draft, { content: 'brand new' });
    expect(result).toEqual({ ok: true, slot: 'markdown', changed: true });
    expect(next.files.markdown.text).toBe('brand new');
    expect(next.dirty).toEqual(['markdown']);
  });

  it('reports no change when content matches the live text', () => {
    const draft = createCanvasDraft(markdown);
    const { result } = applyDraftEdit(draft, { content: 'hello world' });
    expect(result).toEqual({ ok: true, slot: 'markdown', changed: false });
  });
});

describe('save helpers', () => {
  it('builds a guarded full-replacement payload', () => {
    const draft = createCanvasDraft(markdown);
    const payload = draftSavePayload(draft.files.markdown);
    expect(payload).toEqual({
      fileId: 'f1',
      edits: [{ start: 0, end: 11, content: 'hello world' }],
      ifMatchRevision: 2,
      expectedSha256: 'sha-base',
    });
  });

  it('clears dirty and advances the base after save', () => {
    const draft = createCanvasDraft(markdown);
    const edited = applyDraftEdit(draft, { edits: [{ start: 0, end: 5, content: 'HELLO' }] }).draft;
    const saved = markDraftSaved(edited, 'markdown', { sha256: 'sha-new', revisionNo: 3 });
    expect(saved.dirty).toEqual([]);
    expect(saved.files.markdown.baseText).toBe('HELLO world');
    expect(saved.files.markdown.revisionNo).toBe(3);
    expect(saved.files.markdown.sha256).toBe('sha-new');
  });
});
