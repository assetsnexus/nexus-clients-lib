import { canvasFileName, defaultCanvasPath } from './paths.js';

/**
 * Canvas creation over the existing storage rails (no canvas-specific backend
 * commands yet): ensure the folder chain, then upload text files with the
 * correct encryption tier. Phase 2 replaces the upload calls with the generic
 * `anx.storage.file.create-text`; the public API stays the same.
 */

export type CanvasCommandClient = {
  send(command: string, payload?: Record<string, unknown>): Promise<unknown>;
};

export type CanvasBucket = {
  id: string;
  name: string;
  scope: 'private' | 'org';
  orgId?: string;
  ownerUserId?: string;
};

export type CanvasTemplate = 'markdown' | 'html';

export type CreateCanvasInput = {
  workspaceId: string;
  bucketScope: 'private' | 'org';
  visibility?: 'org' | 'member';
  memberId?: string;
  name: string;
  template?: CanvasTemplate;
  /** User-edited base folder (optional). */
  basePath?: string;
  /**
   * Existing folder to create inside (from the storage picker). Wins over
   * `basePath`; the folder must belong to `workspaceId`.
   */
  folderId?: string;
  /**
   * Explicit encryption tier. When omitted it follows bucket scope + visibility
   * (org-visible org bucket → org DEK, otherwise member key).
   */
  encryptionTier?: 'org' | 'user-known';
  /** Markdown body for the markdown template. */
  content?: string;
  /** Entry HTML for the html template (fragment or full document). */
  html?: string;
  css?: string;
  js?: string;
  /** Extra manifest fields (merged over the generated defaults). */
  manifest?: Record<string, unknown>;
};

export type CreateCanvasResult = {
  workspaceId: string;
  canvasPath: string;
  kind: 'markdown' | 'mini-app';
  /** Canvas folder id for a mini-app; the base folder id for markdown. */
  folderId?: string;
  /** Markdown file id. */
  fileId?: string;
  fileIds: string[];
};

export class CanvasApiError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'CanvasApiError';
    this.code = code;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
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
  const rec = record(value);
  if (Array.isArray(value)) return value;
  if (rec && Array.isArray(rec[key])) return rec[key] as unknown[];
  return [];
}

function base64(textValue: string): string {
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(textValue);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }
  const NodeBuffer = (globalThis as unknown as { Buffer?: { from(v: string, e: string): { toString(e: string): string } } })
    .Buffer;
  if (!NodeBuffer) throw new CanvasApiError('No base64 encoder is available');
  return NodeBuffer.from(textValue, 'utf8').toString('base64');
}

function byteLength(textValue: string): number {
  return new TextEncoder().encode(textValue).length;
}

/** Storage workspaces (buckets) the caller can create a canvas in. */
export async function listCanvasBuckets(
  command: CanvasCommandClient,
): Promise<CanvasBucket[]> {
  const body = unwrap(await command.send('anx.storage.workspace.list', {}));
  return list(body, 'items')
    .map((row) => {
      const rec = record(row) ?? {};
      const id = text(rec._id) ?? text(rec.id);
      const name = text(rec.name);
      if (!id || !name) return null;
      const orgId = text(rec.orgId);
      return {
        id,
        name,
        scope: (orgId ? 'org' : 'private') as 'org' | 'private',
        ...(orgId ? { orgId } : {}),
        ...(text(rec.ownerUserId) ? { ownerUserId: text(rec.ownerUserId) } : {}),
      };
    })
    .filter((row): row is CanvasBucket => row !== null);
}

async function findFolder(
  command: CanvasCommandClient,
  workspaceId: string,
  parentFolderId: string | undefined,
  name: string,
): Promise<string | undefined> {
  const body = unwrap(
    await command.send('anx.storage.workspace.folder.list', {
      workspaceId,
      ...(parentFolderId ? { parentFolderId } : {}),
    }),
  );
  for (const row of list(body, 'items')) {
    const rec = record(row) ?? {};
    if (text(rec.name) === name) return text(rec._id) ?? text(rec.id);
  }
  return undefined;
}

async function ensureFolder(
  command: CanvasCommandClient,
  workspaceId: string,
  parentFolderId: string | undefined,
  name: string,
): Promise<string> {
  const existing = await findFolder(command, workspaceId, parentFolderId, name);
  if (existing) return existing;
  const body = unwrap(
    await command.send('anx.storage.workspace.folder.create', {
      workspaceId,
      name,
      ...(parentFolderId ? { parentFolderId } : {}),
    }),
  );
  const id = text(body._id) ?? text(body.id) ?? text(record(body.folder)?._id);
  if (!id) throw new CanvasApiError(`Could not create the folder ${name}`);
  return id;
}

async function ensureFolderChain(
  command: CanvasCommandClient,
  workspaceId: string,
  segments: string[],
): Promise<string | undefined> {
  let parentFolderId: string | undefined;
  for (const segment of segments) {
    if (!segment) continue;
    parentFolderId = await ensureFolder(command, workspaceId, parentFolderId, segment);
  }
  return parentFolderId;
}

async function uploadText(
  command: CanvasCommandClient,
  input: {
    workspaceId: string;
    folderId?: string;
    name: string;
    contentType: string;
    content: string;
    encryptionTier: 'org' | 'user-known';
  },
): Promise<string> {
  const init = unwrap(
    await command.send('anx.file.upload-init', {
      workspaceId: input.workspaceId,
      ...(input.folderId ? { folderId: input.folderId } : {}),
      module: 'canvas',
      originalName: input.name,
      contentType: input.contentType,
      encryptionTier: input.encryptionTier,
      expectedSize: byteLength(input.content),
    }),
  );
  const fileId = text(init.fileId) ?? text(init.id) ?? text(init._id);
  if (!fileId) throw new CanvasApiError(`Could not initialize the upload for ${input.name}`);
  unwrap(
    await command.send('anx.file.upload-complete', {
      fileId,
      base64Data: base64(input.content),
    }),
  );
  return fileId;
}

function defaultMarkdown(name: string, content?: string): string {
  if (content && content.trim()) return content;
  return `# ${name}\n\n`;
}

function defaultHtml(input: CreateCanvasInput): string {
  if (input.html && input.html.trim()) return input.html;
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${input.name}</title>
    <style>${input.css ?? ''}</style>
  </head>
  <body>
    <main id="canvas-root"></main>
    <script>${input.js ?? ''}</script>
  </body>
</html>
`;
}

/**
 * Create a canvas in a storage workspace. Encryption follows the folder scope:
 * `/nexus/org` uses the org DEK; private and member-private use the member key.
 */
export async function createCanvas(
  command: CanvasCommandClient,
  input: CreateCanvasInput,
): Promise<CreateCanvasResult> {
  const template: CanvasTemplate = input.template ?? 'markdown';
  const canvasPath = defaultCanvasPath({
    bucketScope: input.bucketScope,
    visibility: input.visibility,
    memberId: input.memberId,
    name: input.name,
    basePath: input.basePath,
  });
  const segments = canvasPath.split('/').filter(Boolean);
  const canvasName = segments[segments.length - 1] ?? canvasFileName(input.name);
  const baseSegments = segments.slice(0, -1);
  const encryptionTier =
    input.encryptionTier ??
    (input.bucketScope === 'org' && (input.visibility ?? 'member') === 'org'
      ? 'org'
      : 'user-known');
  const baseFolderId = input.folderId
    ? input.folderId
    : await ensureFolderChain(command, input.workspaceId, baseSegments);

  if (template === 'markdown') {
    const fileId = await uploadText(command, {
      workspaceId: input.workspaceId,
      folderId: baseFolderId,
      name: canvasName,
      contentType: 'text/markdown',
      content: defaultMarkdown(input.name, input.content),
      encryptionTier,
    });
    return {
      workspaceId: input.workspaceId,
      canvasPath,
      kind: 'markdown',
      ...(baseFolderId ? { folderId: baseFolderId } : {}),
      fileId,
      fileIds: [fileId],
    };
  }

  const canvasFolderId = await ensureFolder(
    command,
    input.workspaceId,
    baseFolderId,
    canvasName,
  );
  const manifest = {
    version: 1,
    name: input.name,
    entry: 'index.html',
    permissions: {},
    ...(input.manifest ?? {}),
  };
  const manifestFileId = await uploadText(command, {
    workspaceId: input.workspaceId,
    folderId: canvasFolderId,
    name: 'manifest.json',
    contentType: 'application/json',
    content: JSON.stringify(manifest, null, 2),
    encryptionTier,
  });
  const entryFileId = await uploadText(command, {
    workspaceId: input.workspaceId,
    folderId: canvasFolderId,
    name: 'index.html',
    contentType: 'text/html',
    content: defaultHtml(input),
    encryptionTier,
  });
  return {
    workspaceId: input.workspaceId,
    canvasPath,
    kind: 'mini-app',
    folderId: canvasFolderId,
    fileIds: [manifestFileId, entryFileId],
  };
}
