/**
 * Canvas document loading (framework-free).
 *
 * A canvas is either a markdown file (`<name>.canvas.md`) or a folder with the
 * same suffix holding `manifest.json` + an HTML mini-app. This module turns a
 * file/folder reference into renderable content by calling the generic storage
 * commands (`anx.storage.file.read-text`, `anx.storage.bucket.list-files`), so
 * the React/Vue viewers stay thin and share one loading path.
 */
import { CanvasApiError, type CanvasCommandClient } from './api.js';
import { parseCanvasManifest, type NexusCanvasManifest } from './manifest.js';
import { isCanvasName } from './paths.js';

export type CanvasDocumentRef = {
  /** File id for a markdown canvas. */
  fileId?: string;
  /** Folder id for a mini-app canvas (takes precedence over `fileId`). */
  folderId?: string;
  workspaceId?: string;
  name?: string;
  mimeType?: string;
};

export type CanvasFileMeta = {
  fileId: string;
  name: string;
  contentType?: string;
  revisionNo?: number;
  sha256?: string;
  sizeBytes?: number;
};

export type LoadedMarkdownCanvas = {
  kind: 'markdown';
  name: string;
  content: string;
  truncated: boolean;
  file: CanvasFileMeta;
};

export type LoadedMiniAppCanvas = {
  kind: 'mini-app';
  name: string;
  folderId: string;
  workspaceId?: string;
  manifest: NexusCanvasManifest;
  /** Raw file map keyed by lower-case basename. */
  fileIds: Record<string, string>;
  html: string;
  css: string;
  js: string;
  files: CanvasFileMeta[];
  /** Highest revision across the files (for the live-reload guard). */
  revisionNo: number;
};

export type LoadedCanvas = LoadedMarkdownCanvas | LoadedMiniAppCanvas;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function num(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function unwrap(result: unknown): Record<string, unknown> {
  const rec = record(result);
  if (!rec) return {};
  if (rec.ok === false) {
    throw new CanvasApiError(text(rec.message) ?? 'The command failed', text(rec.code));
  }
  if (typeof rec.responseCode === 'number' && rec.responseCode >= 400) {
    const errors = Array.isArray(rec.errorObjects) ? rec.errorObjects : [];
    const first = record(errors[0]);
    throw new CanvasApiError(
      text(first?.message) ?? `The command returned ${rec.responseCode}`,
      text(first?.code),
    );
  }
  return record(rec.data) ?? record(rec.responseObject) ?? rec;
}

function list(value: unknown, key: string): unknown[] {
  if (Array.isArray(value)) return value;
  const rec = record(value);
  return rec && Array.isArray(rec[key]) ? (rec[key] as unknown[]) : [];
}

async function readText(
  command: CanvasCommandClient,
  fileId: string,
): Promise<{ content: string; revisionNo?: number; sha256?: string; sizeBytes?: number; truncated: boolean }> {
  const body = unwrap(await command.send('anx.storage.file.read-text', { fileId }));
  return {
    content: typeof body.content === 'string' ? body.content : '',
    revisionNo: num(body.revisionNo),
    sha256: text(body.sha256),
    sizeBytes: num(body.sizeBytes) ?? num(body.fullSizeBytes),
    truncated: body.truncated === true,
  };
}

/**
 * Load a canvas for display.
 *
 * A `folderId` selects the mini-app runtime; otherwise the reference is read as
 * markdown via `read-text`. Mini-app files are listed with
 * `anx.storage.bucket.list-files` and only the declared entry plus conventional
 * `*.css` / `*.js` companions are read.
 */
export async function loadCanvasDocument(
  command: CanvasCommandClient,
  ref: CanvasDocumentRef,
): Promise<LoadedCanvas> {
  if (ref.folderId) return loadMiniApp(command, ref);
  if (!ref.fileId) {
    throw new CanvasApiError('A canvas needs a fileId or folderId');
  }

  const read = await readText(command, ref.fileId);
  return {
    kind: 'markdown',
    name: ref.name ?? 'canvas.md',
    content: read.content,
    truncated: read.truncated,
    file: {
      fileId: ref.fileId,
      name: ref.name ?? 'canvas.md',
      contentType: ref.mimeType ?? 'text/markdown',
      revisionNo: read.revisionNo,
      sha256: read.sha256,
      sizeBytes: read.sizeBytes,
    },
  };
}

const CONVENTIONAL_CSS = ['styles.css', 'style.css', 'index.css', 'app.css'];
const CONVENTIONAL_JS = ['app.js', 'script.js', 'main.js', 'index.js'];

async function loadMiniApp(
  command: CanvasCommandClient,
  ref: CanvasDocumentRef,
): Promise<LoadedMiniAppCanvas> {
  const folderId = ref.folderId!;
  if (!ref.workspaceId) throw new CanvasApiError('A mini-app canvas needs its workspaceId');

  const listing = unwrap(
    await command.send('anx.storage.bucket.list-files', {
      workspaceId: ref.workspaceId,
      folderId,
      limit: 200,
    }),
  );
  const items = list(listing, 'items');

  const byName = new Map<string, { fileId: string; meta: CanvasFileMeta }>();
  for (const item of items) {
    const rec = record(item) ?? {};
    const fileId = text(rec._id) ?? text(rec.id);
    const name = text(rec.originalName) ?? text(rec.name);
    if (!fileId || !name) continue;
    byName.set(name.toLowerCase(), {
      fileId,
      meta: {
        fileId,
        name,
        contentType: text(rec.contentType),
        revisionNo: num(rec.currentRevisionNo),
        sha256: text(rec.sha256),
        sizeBytes: num(rec.sizeBytes),
      },
    });
  }

  const manifestEntry = byName.get('manifest.json');
  if (!manifestEntry) {
    throw new CanvasApiError('This canvas folder has no manifest.json');
  }
  const manifestRead = await readText(command, manifestEntry.fileId);
  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(manifestRead.content);
  } catch {
    throw new CanvasApiError('manifest.json is not valid JSON');
  }
  const parsed = parseCanvasManifest(rawManifest);
  if (!parsed.ok) {
    throw new CanvasApiError(`Invalid canvas manifest: ${parsed.errors.join('; ')}`);
  }
  const manifest = parsed.manifest;
  const entryName = (manifest.entry ?? 'index.html').toLowerCase();

  const readIfPresent = async (name: string) => {
    const entry = byName.get(name);
    if (!entry) return { content: '', meta: undefined as CanvasFileMeta | undefined };
    const read = await readText(command, entry.fileId);
    return {
      content: read.content,
      meta: {
        ...entry.meta,
        revisionNo: read.revisionNo ?? entry.meta.revisionNo,
        sha256: read.sha256 ?? entry.meta.sha256,
        sizeBytes: read.sizeBytes ?? entry.meta.sizeBytes,
      } as CanvasFileMeta,
    };
  };

  const html = await readIfPresent(entryName);
  const cssName = CONVENTIONAL_CSS.find((n) => byName.has(n));
  const jsName = CONVENTIONAL_JS.find((n) => byName.has(n));
  const css = cssName ? await readIfPresent(cssName) : { content: '', meta: undefined };
  const js = jsName ? await readIfPresent(jsName) : { content: '', meta: undefined };

  const files: CanvasFileMeta[] = [
    { ...manifestEntry.meta, revisionNo: manifestRead.revisionNo ?? manifestEntry.meta.revisionNo },
    ...(html.meta ? [html.meta] : []),
    ...(css.meta ? [css.meta] : []),
    ...(js.meta ? [js.meta] : []),
  ];
  const revisionNo = files.reduce((max, f) => Math.max(max, f.revisionNo ?? 0), 0);

  const fileIds: Record<string, string> = {};
  for (const [name, entry] of byName) fileIds[name] = entry.fileId;

  return {
    kind: 'mini-app',
    name: ref.name ?? manifest.name,
    folderId,
    ...(ref.workspaceId ? { workspaceId: ref.workspaceId } : {}),
    manifest,
    html: html.content,
    css: css.content,
    js: js.content,
    files,
    fileIds,
    revisionNo,
  };
}

/** True when a file/folder reference looks like a canvas (name or folder id). */
export function isCanvasRef(ref: CanvasDocumentRef): boolean {
  return !!ref.folderId || (!!ref.name && isCanvasName(ref.name));
}
