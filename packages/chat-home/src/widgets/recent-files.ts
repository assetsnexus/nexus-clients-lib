import type { HomeWidgetContext, HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import type { HomeIdentityRef } from '../contracts.js';
import {
  asRecord,
  firstStr,
  iso,
  listFrom,
  num,
  unwrapCommandResult,
} from '../command.js';
import { resolvePublicAssetUrl } from '../assets.js';
import {
  appletIdentities,
  dedupeBy,
  fanOutIdentities,
  sendAsIdentity,
  sendAsIdentityKey,
  sortByDateDesc,
} from '../identities.js';

export type HomeFileSource = 'storage' | 'workspace' | 'data_room';

export type HomeRecentFileItem = {
  id: string;
  name: string;
  /** `canvas` rows open in the canvas viewer; others in the host file viewer. */
  kind?: 'canvas' | 'file';
  module?: string;
  contentType?: string;
  sizeBytes?: number;
  updatedAt?: string;
  workspaceId?: string;
  /** Folder id when the row is a mini-app canvas folder (not a single file). */
  folderId?: string;
  /** Where the file lives, so the row can name its source. */
  source: HomeFileSource;
  sourceId?: string;
  sourceName?: string;
  /** Short-lived browser URL, so a click opens the file in the host viewer. */
  url?: string;
  /** Agent-recognisable open path (`bfstorage://<workspaceId>/<fileId>`). */
  openPath?: string;
  /** Identity (private context / org membership) the file belongs to. */
  identityKey?: string;
  identityLabel?: string;
};

function toItem(raw: unknown): HomeRecentFileItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec._id, rec.id, rec.fileId);
  const name = firstStr(rec.originalName, rec.name, rec.fileName);
  if (!id || !name) return null;
  const workspaceId = firstStr(rec.workspaceId);
  const folderId = firstStr(rec.folderId);
  return {
    id,
    name,
    kind: /\.canvas\.md$/i.test(name) ? 'canvas' : 'file',
    module: firstStr(rec.module),
    contentType: firstStr(rec.contentType, rec.mimeType),
    sizeBytes: num(rec.sizeBytes),
    updatedAt: iso(rec.updatedAt) ?? iso(rec.createdAt),
    workspaceId,
    ...(folderId ? { folderId } : {}),
    source: workspaceId ? 'workspace' : 'storage',
    sourceId: workspaceId,
    openPath: workspaceId ? `bfstorage://${workspaceId}/${id}` : `bfstorage://${id}`,
  };
}

type SourceInfo = { kind: 'workspace' | 'data_room'; name: string };

type FolderInfo = { name: string; isCanvas: boolean };

/**
 * Folder names for one workspace, keyed by folder id. A folder whose name ends
 * in `.canvas.md` is a mini-app canvas: its files collapse into one row.
 */
async function loadFolderNames(
  ctx: HomeWidgetContext,
  identity: HomeIdentityRef,
  workspaceId: string,
): Promise<Map<string, FolderInfo>> {
  const map = new Map<string, FolderInfo>();
  const payload = await settle(() =>
    sendAsIdentity(ctx, identity, 'anx.storage.workspace.folder.list', {
      workspaceId,
      parentFolderId: '*',
    }).then(unwrapCommandResult),
  );
  for (const raw of listFrom(payload, 'items')) {
    const rec = asRecord(raw);
    const id = firstStr(rec._id, rec.id, rec.folderId);
    const name = firstStr(rec.name, rec.title);
    if (id && name) map.set(id, { name, isCanvas: /\.canvas\.md$/i.test(name) });
  }
  return map;
}

async function settle<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/**
 * Names of this identity's workspaces and data rooms, keyed by
 * `identityKey|workspaceId` so ids from different orgs cannot collide.
 */
async function loadSourceNames(
  ctx: HomeWidgetContext,
  identity: HomeIdentityRef,
): Promise<Map<string, SourceInfo>> {
  const map = new Map<string, SourceInfo>();
  const [workspaces, rooms] = await Promise.all([
    settle(() =>
      sendAsIdentity(ctx, identity, 'anx.workspace.list.all', {
        limit: 100,
        visibility: 'all',
      }).then(unwrapCommandResult),
    ),
    settle(() =>
      sendAsIdentity(ctx, identity, 'anx.data-room.list', {
        limit: 100,
      }).then(unwrapCommandResult),
    ),
  ]);

  for (const raw of listFrom(workspaces, 'workspaces')) {
    const rec = asRecord(raw);
    const id = firstStr(rec.id, rec._id, rec.workspaceId);
    const name = firstStr(rec.name, rec.title);
    if (id && name) map.set(`${identity.key}|${id}`, { kind: 'workspace', name });
  }
  for (const raw of listFrom(rooms, 'dataRooms', 'rooms')) {
    const rec = asRecord(raw);
    const id = firstStr(rec.id, rec._id, rec.dataRoomId);
    const name = firstStr(rec.name, rec.title);
    if (id && name) map.set(`${identity.key}|${id}`, { kind: 'data_room', name });
  }
  return map;
}

/**
 * Recently touched files across the caller's private storage and every org
 * membership, each labelled with its source (storage / workspace / data room).
 */
export const recentFilesWidget: HomeWidgetDefinition<HomeRecentFileItem[]> = {
  id: 'recent-files',
  titleKey: 'home.recentFiles.title',
  order: 40,
  refreshOn: ['file', 'storage'],
  async load(ctx): Promise<HomeWidgetLoadResult<HomeRecentFileItem[]>> {
    const identities = appletIdentities(ctx, 'all');
    const out = await fanOutIdentities(identities, async (identity) => {
      const payload = unwrapCommandResult(
        await sendAsIdentity(ctx, identity, 'anx.file.list', { limit: 6 }),
      );
      return listFrom(payload)
        .map(toItem)
        .filter((item): item is HomeRecentFileItem => item !== null)
        .map((item) => ({
          ...item,
          identityKey: identity.key,
          identityLabel: identity.label,
        }));
    });

    const items = sortByDateDesc(
      dedupeBy(out.items, (item) => item.id),
      (item) => item.updatedAt,
    ).slice(0, 6);
    if (!items.length) {
      if (out.failed === identities.length && out.error) throw out.error;
      return { status: 'empty', data: [], partial: out.failed > 0 };
    }

    const identityByKey = new Map(identities.map((identity) => [identity.key, identity]));
    const workspaceKeys = Array.from(
      new Set(items.filter((item) => item.workspaceId).map((item) => item.identityKey)),
    ).filter((key): key is string => Boolean(key));
    const sourceMaps = new Map<string, Map<string, SourceInfo>>();
    await Promise.all(
      workspaceKeys.map(async (key) => {
        const identity = identityByKey.get(key);
        if (identity) sourceMaps.set(key, await loadSourceNames(ctx, identity));
      }),
    );

    const labelled = items.map((item) => {
      if (!item.workspaceId || !item.identityKey) return item;
      const hit = sourceMaps.get(item.identityKey)?.get(`${item.identityKey}|${item.workspaceId}`);
      return {
        ...item,
        source: hit?.kind ?? 'workspace',
        sourceName: hit?.name ?? item.workspaceId,
      };
    });

    // Resolve folder names so a mini-app canvas folder collapses its files into
    // one row and opens in the canvas viewer instead of the file viewer.
    const folderMaps = new Map<string, Map<string, FolderInfo>>();
    const folderKeys = Array.from(
      new Set(
        labelled
          .filter((item) => item.folderId && item.workspaceId && item.identityKey)
          .map((item) => `${item.identityKey}|${item.workspaceId}`),
      ),
    );
    await Promise.all(
      folderKeys.map(async (key) => {
        const [identityKey, workspaceId] = key.split('|');
        const identity = identityByKey.get(identityKey);
        if (identity) folderMaps.set(key, await loadFolderNames(ctx, identity, workspaceId));
      }),
    );

    // Collapse a canvas folder's files into one row keyed by the folder id.
    const bundled = new Map<string, HomeRecentFileItem>();
    for (const item of labelled) {
      if (item.folderId && item.workspaceId && item.identityKey) {
        const folder = folderMaps
          .get(`${item.identityKey}|${item.workspaceId}`)
          ?.get(item.folderId);
        if (folder?.isCanvas) {
          const key = `${item.identityKey}|${item.folderId}`;
          if (!bundled.has(key)) {
            bundled.set(key, {
              ...item,
              id: item.folderId,
              name: folder.name,
              kind: 'canvas',
              folderId: item.folderId,
              url: undefined,
              openPath: `bfstorage://${item.workspaceId}/${item.folderId}`,
            });
          }
          continue;
        }
      }
      bundled.set(`${item.identityKey}|${item.id}`, item);
    }

    // Mint a short-lived display URL per visible file row so a click can open the
    // file in the chat's viewer without another command at click time. Canvas
    // folder rows have no file id, so they skip the URL mint.
    const withUrls = await Promise.all(
      Array.from(bundled.values()).map(async (item) => {
        if (item.kind === 'canvas' && item.folderId) return item;
        try {
          const body = asRecord(
            unwrapCommandResult(
              await sendAsIdentityKey(ctx, item.identityKey, 'anx.file.display-url', {
                fileId: item.id,
              }),
            ),
          );
          const url = firstStr(body.url, body.publicUrl, body.downloadUrl);
          return url
            ? {
                ...item,
                url: resolvePublicAssetUrl(url, ctx.publicFilesBaseUrl, ctx.portalBaseUrl),
              }
            : item;
        } catch {
          return item;
        }
      }),
    );

    return { status: 'ok', data: withUrls, partial: out.failed > 0 };
  },
};
