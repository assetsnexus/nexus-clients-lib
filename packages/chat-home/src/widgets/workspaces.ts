import type { HomeWidgetContext, HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import {
  asRecord,
  firstStr,
  iso,
  listFrom,
  num,
  str,
  unwrapCommandResult,
} from '../command.js';
import {
  appletIdentities,
  dedupeBy,
  fanOutIdentities,
  sendAsIdentity,
  sortByDateDesc,
} from '../identities.js';
import type { HomeIdentityRef } from '../contracts.js';

export type WorkspaceAppletKind = 'workspace' | 'canvas';

export type WorkspaceAppletItem = {
  id: string;
  kind: WorkspaceAppletKind;
  title: string;
  subtitle?: string;
  updatedAt?: string;
  itemCount?: number;
  accessMode?: string;
  /** Workspace rows: the workspace to open. */
  workspaceId?: string;
  workspaceName?: string;
  /** Canvas rows: the markdown file to open in the viewer. */
  fileId?: string;
  /** Canvas rows: a mini-app folder (manifest.json + entry). */
  folderId?: string;
  fileName?: string;
  mimeType?: string;
  /** Canvas rows: `.plan.md` (an agent/plan doc) rather than a plain markdown canvas. */
  plan?: boolean;
  identityKey?: string;
  identityLabel?: string;
};

export const WORKSPACE_VARIANTS = [
  { id: 'workspaces', titleKey: 'home.workspaces.workspaces' },
  { id: 'canvases', titleKey: 'home.workspaces.canvases' },
] as const;

type WorkspaceRecord = {
  id: string;
  name: string;
  updatedAt?: string;
  accessMode?: string;
  itemCount: number;
  items: Record<string, unknown>[];
  identityKey?: string;
  identityLabel?: string;
};

const MARKDOWN_MIME = /^text\/(x-)?markdown\b/i;
const MARKDOWN_FILE = /\.md$/i;
const PLAN_FILE = /\.plan\.md$/i;

function isMarkdown(item: Record<string, unknown>): boolean {
  const label = firstStr(item.label, item.title, item.fileName) ?? '';
  const mime = str(item.mimeType) ?? '';
  return MARKDOWN_FILE.test(label) || MARKDOWN_MIME.test(mime);
}

function workspaceOf(raw: unknown, identity: HomeIdentityRef): WorkspaceRecord | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.id, rec._id, rec.workspaceId);
  const name = firstStr(rec.name, rec.title);
  if (!id || !name) return null;
  const items = listFrom(rec, 'items').filter(
    (entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'),
  );
  return {
    id,
    name,
    updatedAt: iso(rec.updatedAt) ?? iso(rec.createdAt),
    accessMode: firstStr(rec.accessMode, rec.ownerScope),
    itemCount: num(rec.itemCount) ?? items.length,
    items,
    identityKey: identity.key,
    identityLabel: identity.label,
  };
}

async function loadWorkspaces(ctx: HomeWidgetContext): Promise<WorkspaceRecord[]> {
  const identities = appletIdentities(ctx, 'all');
  const out = await fanOutIdentities(identities, async (identity) => {
    const payload = unwrapCommandResult(
      await sendAsIdentity(ctx, identity, 'anx.workspace.list.all', {
        limit: 20,
        offset: 0,
        visibility: 'all',
      }),
    );
    return listFrom(payload, 'workspaces')
      .map((raw) => workspaceOf(raw, identity))
      .filter((row): row is WorkspaceRecord => row !== null);
  });
  if (!out.items.length && out.failed === identities.length && out.error) throw out.error;
  return sortByDateDesc(dedupeBy(out.items, (row) => row.id), (row) => row.updatedAt);
}

async function loadWorkspaceTab(
  ctx: HomeWidgetContext,
): Promise<HomeWidgetLoadResult<WorkspaceAppletItem[]>> {
  const workspaces = await loadWorkspaces(ctx);
  const items = workspaces.slice(0, 8).map<WorkspaceAppletItem>((row) => ({
    id: row.id,
    kind: 'workspace',
    title: row.name,
    subtitle: [row.accessMode, `${row.itemCount} item${row.itemCount === 1 ? '' : 's'}`]
      .filter(Boolean)
      .join(' · '),
    updatedAt: row.updatedAt,
    itemCount: row.itemCount,
    accessMode: row.accessMode,
    workspaceId: row.id,
    workspaceName: row.name,
    identityKey: row.identityKey,
    identityLabel: row.identityLabel,
  }));
  const stats = [
    {
      id: 'workspaces',
      labelKey: 'home.workspaces.count',
      value: workspaces.length,
      tone: workspaces.length ? ('muted' as const) : ('muted' as const),
    },
  ];
  return items.length
    ? { status: 'ok', data: items, stats }
    : { status: 'empty', data: [], stats };
}

/**
 * Canvases: markdown/plan files linked in a workspace (a static mini-app /
 * document surface). They open in the host's markdown viewer; no separate
 * backend is involved.
 */
async function loadCanvasTab(
  ctx: HomeWidgetContext,
): Promise<HomeWidgetLoadResult<WorkspaceAppletItem[]>> {
  const workspaces = await loadWorkspaces(ctx);
  const canvases: WorkspaceAppletItem[] = [];
  for (const workspace of workspaces) {
    for (const item of workspace.items) {
      const fileId = firstStr(item.fileId);
      const entityType = str(item.entityType);
      const folderId =
        firstStr(item.folderId) ??
        (entityType === 'storage_folder' ? firstStr(item.entityId, item.id) : undefined);
      // A folder-shaped canvas is a mini-app even though its name ends in .md.
      if (!fileId && !folderId) continue;
      if (!folderId && !isMarkdown(item)) continue;
      const fileName = firstStr(item.label, item.title, item.fileName) ?? 'canvas.md';
      const plan = !folderId && PLAN_FILE.test(fileName);
      canvases.push({
        id: `${workspace.id}:${folderId ?? fileId}`,
        kind: 'canvas',
        title: fileName.replace(/\.plan\.md$/i, '').replace(/\.md$/i, ''),
        subtitle: `${workspace.name}${plan ? ' · plan' : folderId ? ' · mini-app' : ' · markdown'}`,
        updatedAt: workspace.updatedAt,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        fileId,
        folderId,
        fileName,
        mimeType: firstStr(item.mimeType) ?? 'text/markdown',
        plan,
        identityKey: workspace.identityKey,
        identityLabel: workspace.identityLabel,
      });
    }
  }
  const sorted = sortByDateDesc(
    canvases.sort((a, b) => Number(Boolean(b.plan)) - Number(Boolean(a.plan))),
    (item) => item.updatedAt,
  ).slice(0, 8);
  const stats = [
    {
      id: 'canvases',
      labelKey: 'home.workspaces.canvasCount',
      value: sorted.length,
      tone: 'muted' as const,
    },
  ];
  return sorted.length
    ? { status: 'ok', data: sorted, stats }
    : { status: 'empty', data: [], stats };
}

/**
 * Workspaces applet: the caller's own and shared-with-them conversation
 * workspaces (most recent first), and the markdown/plan canvases linked in them.
 * One bounded `anx.workspace.list.all` per identity; no per-workspace reads.
 */
export const workspacesWidget: HomeWidgetDefinition<WorkspaceAppletItem[]> = {
  id: 'workspaces',
  titleKey: 'home.workspaces.title',
  order: 35,
  defaultVariant: 'workspaces',
  variants: WORKSPACE_VARIANTS.map((v) => ({ id: v.id, titleKey: v.titleKey })),
  refreshOn: ['workspace', 'file', 'storage'],
  async load(ctx, opts): Promise<HomeWidgetLoadResult<WorkspaceAppletItem[]>> {
    const variant = opts?.variant === 'canvases' ? 'canvases' : 'workspaces';
    return variant === 'canvases' ? loadCanvasTab(ctx) : loadWorkspaceTab(ctx);
  },
};
