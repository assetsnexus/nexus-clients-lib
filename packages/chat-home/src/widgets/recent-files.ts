import type { HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import { asRecord, firstStr, iso, listFrom, num, unwrapCommandResult } from '../command.js';

export type HomeRecentFileItem = {
  id: string;
  name: string;
  module?: string;
  contentType?: string;
  sizeBytes?: number;
  updatedAt?: string;
  workspaceId?: string;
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
    openPath: workspaceId ? `bfstorage://${workspaceId}/${id}` : undefined,
  };
}

/**
 * Recently touched files for the caller's org/user storage. The list command is
 * tenant-scoped from the identity; the widget only asks for a small page.
 */
export const recentFilesWidget: HomeWidgetDefinition<HomeRecentFileItem[]> = {
  id: 'recent-files',
  titleKey: 'home.recentFiles.title',
  order: 40,
  refreshOn: ['file', 'storage'],
  async load(ctx): Promise<HomeWidgetLoadResult<HomeRecentFileItem[]>> {
    const payload = unwrapCommandResult(
      await ctx.command.send('anx.file.list', { limit: 6, sort: 'recent' }),
    );
    const items = listFrom(payload)
      .map(toItem)
      .filter((item): item is HomeRecentFileItem => item !== null)
      .slice(0, 6);
    return items.length ? { status: 'ok', data: items } : { status: 'empty', data: [] };
  },
};
