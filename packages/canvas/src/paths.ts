/**
 * Canvas storage paths.
 *
 * A canvas is either a single markdown file (`<name>.canvas.md`) or a storage
 * folder with the same suffix containing `manifest.json` + an HTML mini-app.
 *
 * Default locations (relative to the chosen storage workspace/bucket):
 *   private bucket            /nexus/canvas/<name>.canvas.md
 *   org bucket, org-visible   /nexus/org/canvas/<name>.canvas.md
 *   org bucket, member-only   /nexus/org_members/<memberId>/canvas/<name>.canvas.md
 *
 * The member segment is the caller's membership id, never the user id, so a
 * member's private canvas follows that membership.
 */

export type CanvasBucketScope = 'private' | 'org';
export type CanvasVisibility = 'org' | 'member';
export type CanvasKind = 'markdown' | 'mini-app';

export const CANVAS_SUFFIX = '.canvas.md';

const SEPARATORS = /[^a-z0-9-]+/g;

/** Slug a human canvas name; strips an existing `.canvas.md` suffix. */
export function slugCanvasName(name: string): string {
  const slug = String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.canvas\.md$/i, '')
    .replace(SEPARATORS, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || 'canvas';
}

/** The file/folder name for a canvas (`<slug>.canvas.md`). */
export function canvasFileName(name: string): string {
  return `${slugCanvasName(name)}${CANVAS_SUFFIX}`;
}

/** True for a file or folder that is a canvas (suffix check only). */
export function isCanvasName(name: string): boolean {
  return /\.canvas\.md$/i.test(String(name ?? '').trim());
}

/** A folder-shaped canvas is the mini-app runtime; a file is markdown. */
export function canvasKindFromName(_name: string, isFolder = false): CanvasKind {
  return isFolder ? 'mini-app' : 'markdown';
}

/** Human label for a canvas path/file (`ops-board.canvas.md` → `ops-board`). */
export function canvasLabel(name: string): string {
  return String(name ?? '')
    .trim()
    .replace(/\.canvas\.md$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFolder(base: string): string {
  let value = String(base ?? '').trim();
  if (!value) return '';
  if (!value.startsWith('/')) value = `/${value}`;
  return value.replace(/\/+$/, '');
}

/**
 * Resolve the default canvas path for a bucket + visibility choice.
 *
 * `basePath` is the user-edited folder (or full base) and wins when present.
 */
export function defaultCanvasPath(input: {
  bucketScope: CanvasBucketScope;
  visibility?: CanvasVisibility;
  memberId?: string | null;
  name: string;
  basePath?: string | null;
}): string {
  const file = canvasFileName(input.name);
  const customBase = normalizeFolder(input.basePath ?? '');
  if (customBase) return `${customBase}/${file}`;

  if (input.bucketScope === 'private') return `/nexus/canvas/${file}`;

  const visibility = input.visibility ?? 'member';
  if (visibility === 'org') return `/nexus/org/canvas/${file}`;

  const memberId = String(input.memberId ?? '').trim();
  return memberId
    ? `/nexus/org_members/${memberId}/canvas/${file}`
    : `/nexus/org_members/canvas/${file}`;
}
