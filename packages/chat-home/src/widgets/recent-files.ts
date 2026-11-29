import type { HomeWidgetContext, HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import {
  asRecord,
  firstStr,
  iso,
  listFrom,
  num,
  unwrapCommandResult,
} from '../command.js';
import { resolvePublicAssetUrl } from '../assets.js';

export type HomeFileSource = 'storage' | 'workspace' | 'data_room';

export type HomeRecentFileItem = {
  id: string;
  name: string;
  module?: string;
  contentType?: string;
  sizeBytes?: number;
  updatedAt?: string;
  workspaceId?: string;
  /** Where the file lives, so the row can name its source. */
  source: HomeFileSource;
  sourceId?: string;
  sourceName?: string;
  /** Short-lived browser URL, so a click opens the file in the host viewer. */
  url?: string;
  /** Agent-recognisable open path (`bfstorage://<workspaceId>/<fileId>`). */
  openPath?: string;
};

function toItem(raw: unknown): HomeRecentFileItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec._id, rec.id, rec.fileId);
  const name = firstStr(rec.originalName, rec.name, rec.fileName);
  if (!id || !name) return null;
  const workspaceId = firstStr(rec.workspaceId);
  return {
    id,
    name,
    module: firstStr(rec.module),
    contentType: firstStr(rec.contentType, rec.mimeType),
    sizeBytes: num(rec.sizeBytes),
    updatedAt: iso(rec.updatedAt) ?? iso(rec.createdAt),
    workspaceId,
    source: workspaceId ? 'workspace' : 'storage',
    sourceId: workspaceId,
    openPath: workspaceId ? `bfstorage://${workspaceId}/${id}` : `bfstorage://${id}`,
  };
}

type SourceInfo = { kind: 'workspace' | 'data_room'; name: string };

async function settle<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/**
 * Resolve workspace/data-room names for the visible files. Both lists are
 * best-effort: a failed lookup leaves the row labelled by its raw source kind
 * rather than hiding the file.
 */
async function loadSourceNames(ctx: HomeWidgetContext): Promise<Map<string, SourceInfo>> {
  const map = new Map<string, SourceInfo>();
  const [workspaces, rooms] = await Promise.all([
    settle(() =>
      ctx.command
        .send('anx.workspace.list.all', { limit: 100, visibility: 'all' })
        .then(unwrapCommandResult),
    ),
    settle(() => ctx.command.send('anx.data-room.list', { limit: 100 }).then(unwrapCommandResult)),
  ]);

  for (const raw of listFrom(workspaces, 'workspaces')) {
    const rec = asRecord(raw);
    const id = firstStr(rec.id, rec._id, rec.workspaceId);
    const name = firstStr(rec.name, rec.title);
    if (id && name) map.set(id, { kind: 'workspace', name });
  }
  for (const raw of listFrom(rooms, 'dataRooms', 'rooms')) {
    const rec = asRecord(raw);
    const id = firstStr(rec.id, rec._id, rec.dataRoomId);
    const name = firstStr(rec.name, rec.title);
    if (id && name) map.set(id, { kind: 'data_room', name });
  }
  return map;
}

/**
 * Recently touched files for the caller's storage, each labelled with its
 * source (plain storage / workspace / data room) so the row can say where it
 * lives. The list command is tenant-scoped from the identity.
 */
export const recentFilesWidget: HomeWidgetDefinition<HomeRecentFileItem[]> = {
  id: 'recent-files',
  titleKey: 'home.recentFiles.title',
  order: 40,
  refreshOn: ['file', 'storage'],
  async load(ctx): Promise<HomeWidgetLoadResult<HomeRecentFileItem[]>> {
    const payload = unwrapCommandResult(
      await ctx.command.send('anx.file.list', { limit: 6 }),
    );
    const items = listFrom(payload)
      .map(toItem)
      .filter((item): item is HomeRecentFileItem => item !== null)
      .slice(0, 6);
    if (!items.length) return { status: 'empty', data: [] };

    const needsLookup = items.some((item) => item.workspaceId);
    const names = needsLookup ? await loadSourceNames(ctx) : new Map<string, SourceInfo>();

    const labelled = items.map((item) => {
      if (!item.workspaceId) return item;
      const hit = names.get(item.workspaceId);
      return {
        ...item,
        source: hit?.kind ?? 'workspace',
        sourceName: hit?.name ?? item.workspaceId,
      };
    });

    // Mint a short-lived display URL per visible row so a click can open the file
    // in the chat's viewer without another command at click time.
    const withUrls = await Promise.all(
      labelled.map(async (item) => {
        try {
          const body = asRecord(
            unwrapCommandResult(
              await ctx.command.send('anx.file.display-url', { fileId: item.id }),
            ),
          );
          const url = firstStr(body.url, body.publicUrl, body.downloadUrl);
          return url
            ? { ...item, url: resolvePublicAssetUrl(url, ctx.publicFilesBaseUrl) }
            : item;
        } catch {
          return item;
        }
      }),
    );

    return { status: 'ok', data: withUrls };
  },
};
