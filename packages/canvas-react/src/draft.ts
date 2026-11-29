/**
 * Canvas live draft (framework-free).
 *
 * The viewer keeps a mutable draft next to the last loaded (persisted) text.
 * Page tools apply edits to the draft only; `save()` writes it back through
 * `anx.storage.file.apply-edits` using the loaded revision/sha as the guard.
 */
import type { LoadedCanvas } from '@nexus/canvas';

export type CanvasEdit = { start: number; end: number; content: string };

export type CanvasDraftFile = {
  slot: string;
  /** File record id; absent for a slot that cannot be saved yet. */
  fileId?: string;
  text: string;
  baseText: string;
  revisionNo?: number;
  sha256?: string;
};

export type CanvasDraft = {
  kind: 'markdown' | 'mini-app';
  files: Record<string, CanvasDraftFile>;
  dirty: string[];
};

const CONVENTIONAL_CSS = ['styles.css', 'style.css', 'index.css', 'app.css'];
const CONVENTIONAL_JS = ['app.js', 'script.js', 'main.js', 'index.js'];

function entryName(doc: LoadedCanvas): string {
  return doc.kind === 'mini-app' ? (doc.manifest.entry ?? 'index.html').toLowerCase() : '';
}

function fileNameFor(doc: LoadedCanvas, slot: string): string | undefined {
  if (doc.kind !== 'mini-app') return undefined;
  if (slot === 'html') return entryName(doc);
  if (slot === 'css') return CONVENTIONAL_CSS.find((name) => doc.fileIds[name]);
  if (slot === 'js') return CONVENTIONAL_JS.find((name) => doc.fileIds[name]);
  return undefined;
}

function fileIdFor(doc: LoadedCanvas, slot: string): string | undefined {
  if (doc.kind !== 'mini-app') return doc.kind === 'markdown' ? doc.file.fileId : undefined;
  const name = fileNameFor(doc, slot);
  return name ? doc.fileIds[name] : undefined;
}

function metaFor(doc: LoadedCanvas, slot: string): { revisionNo?: number; sha256?: string } {
  if (doc.kind === 'markdown') {
    return { revisionNo: doc.file.revisionNo, sha256: doc.file.sha256 };
  }
  const name = fileNameFor(doc, slot);
  const meta = name ? doc.files.find((file) => file.name.toLowerCase() === name) : undefined;
  return { revisionNo: meta?.revisionNo, sha256: meta?.sha256 };
}

export function createCanvasDraft(doc: LoadedCanvas): CanvasDraft {
  const files: Record<string, CanvasDraftFile> = {};
  if (doc.kind === 'markdown') {
    files.markdown = {
      slot: 'markdown',
      fileId: doc.file.fileId,
      text: doc.content,
      baseText: doc.content,
      revisionNo: doc.file.revisionNo,
      sha256: doc.file.sha256,
    };
  } else {
    for (const slot of ['html', 'css', 'js'] as const) {
      const text = slot === 'html' ? doc.html : slot === 'css' ? doc.css : doc.js;
      const fileId = fileIdFor(doc, slot);
      if (!fileId && !text) continue;
      files[slot] = { slot, fileId, text, baseText: text, ...metaFor(doc, slot) };
    }
  }
  return { kind: doc.kind, files, dirty: [] };
}

/** Map an edit target (`fileId` or slot) to a draft slot. */
export function draftSlotForFile(draft: CanvasDraft, fileId: string | undefined): string | null {
  if (draft.kind === 'markdown') return 'markdown';
  if (!fileId) return 'html';
  const hit = Object.values(draft.files).find((file) => file.fileId === fileId);
  return hit?.slot ?? null;
}

export function applyEditsToText(
  text: string,
  edits: CanvasEdit[],
): { ok: true; text: string } | { ok: false; error: string } {
  const ordered = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 0; i < ordered.length; i += 1) {
    const edit = ordered[i];
    if (!Number.isFinite(edit.start) || !Number.isFinite(edit.end)) {
      return { ok: false, error: `edit ${i} has a non-numeric range` };
    }
    if (edit.start < 0 || edit.end < edit.start || edit.end > text.length) {
      return { ok: false, error: `edit ${i} is out of range` };
    }
    if (i > 0 && edit.start < ordered[i - 1].end) {
      return { ok: false, error: 'edits overlap' };
    }
  }
  let next = text;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const edit = ordered[i];
    next = next.slice(0, edit.start) + edit.content + next.slice(edit.end);
  }
  return { ok: true, text: next };
}

export type CanvasDraftApplyResult =
  | { ok: true; slot: string; changed: boolean }
  | { ok: false; error: string };

/** Apply one page tool edit to the draft (never persists). */
export function applyDraftEdit(
  draft: CanvasDraft,
  args: Record<string, unknown>,
): { draft: CanvasDraft; result: CanvasDraftApplyResult } {
  const fileId = typeof args.fileId === 'string' ? args.fileId : undefined;
  const slot = draftSlotForFile(draft, fileId);
  if (!slot) return { draft, result: { ok: false, error: `unknown file: ${fileId ?? '(none)'}` } };
  const file = draft.files[slot];
  if (!file) return { draft, result: { ok: false, error: `no draft for ${slot}` } };
  const edits: CanvasEdit[] = [];
  if (typeof args.content === 'string') {
    // Full-file write: replace the whole live text in one edit.
    edits.push({ start: 0, end: file.text.length, content: args.content });
  } else {
    const rawEdits = Array.isArray(args.edits) ? args.edits : [];
    for (const raw of rawEdits) {
      const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      if (typeof rec.content !== 'string') {
        return { draft, result: { ok: false, error: 'each edit needs string content' } };
      }
      edits.push({ start: Number(rec.start), end: Number(rec.end), content: rec.content });
    }
    if (!edits.length) return { draft, result: { ok: false, error: 'edits[] or content is required' } };
  }
  const applied = applyEditsToText(file.text, edits);
  if (!applied.ok) return { draft, result: applied };
  const changed = applied.text !== file.text;
  if (!changed) return { draft, result: { ok: true, slot, changed: false } };
  const files = { ...draft.files, [slot]: { ...file, text: applied.text } };
  const dirty = draft.dirty.includes(slot) ? draft.dirty : [...draft.dirty, slot];
  return { draft: { ...draft, files, dirty }, result: { ok: true, slot, changed: true } };
}

/** Persist payload for one dirty slot (full replacement + revision guard). */
export function draftSavePayload(file: CanvasDraftFile): Record<string, unknown> {
  return {
    ...(file.fileId ? { fileId: file.fileId } : {}),
    edits: [{ start: 0, end: file.baseText.length, content: file.text }],
    ...(file.revisionNo !== undefined ? { ifMatchRevision: file.revisionNo } : {}),
    ...(file.sha256 ? { expectedSha256: file.sha256 } : {}),
  };
}

export function markDraftSaved(
  draft: CanvasDraft,
  slot: string,
  result: { sha256?: string; revisionNo?: number },
): CanvasDraft {
  const file = draft.files[slot];
  if (!file) return draft;
  const files = {
    ...draft.files,
    [slot]: {
      ...file,
      baseText: file.text,
      revisionNo: result.revisionNo ?? file.revisionNo,
      sha256: result.sha256 ?? file.sha256,
    },
  };
  return { ...draft, files, dirty: draft.dirty.filter((row) => row !== slot) };
}
