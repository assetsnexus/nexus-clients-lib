import type { HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import {
  asRecord,
  firstStr,
  iso,
  listFrom,
  str,
  unwrapCommandResult,
} from '../command.js';

export type HomeNotificationItem = {
  id: string;
  title: string;
  body?: string;
  createdAt?: string;
  read: boolean;
  priority?: string;
  type?: string;
  urgent?: boolean;
  deepLink?: string;
  appId?: string;
  actionCount?: number;
};

const DEEP_LINK_KEYS = ['deepLink', 'deep_link', 'url', 'link', 'href'];

function deepLinkOf(rec: Record<string, unknown>): string | undefined {
  for (const container of [rec, asRecord(rec.data), asRecord(rec.presentation), asRecord(rec.meta)]) {
    for (const key of DEEP_LINK_KEYS) {
      const hit = firstStr(container[key]);
      if (hit) return hit;
    }
  }
  return undefined;
}

function toItem(raw: unknown): HomeNotificationItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.id, rec._id, rec.notificationId);
  const title = firstStr(rec.title);
  if (!id || !title) return null;
  const actions = listFrom(rec, 'actions');
  return {
    id,
    title,
    body: str(rec.body),
    createdAt: iso(rec.createdAt),
    read: Boolean(rec.readAt) || rec.read === true,
    priority: str(rec.priority),
    type: str(rec.type),
    urgent: rec.urgent === true,
    deepLink: deepLinkOf(rec),
    appId: firstStr(rec.oauthClientId, asRecord(rec.source).clientId),
    actionCount: actions.length || undefined,
  };
}

/**
 * Unread notifications for the active identity. The region already scopes the
 * org/user rail from the caller identity, so this never enumerates another
 * org's inbox.
 */
export const notificationsWidget: HomeWidgetDefinition<HomeNotificationItem[]> = {
  id: 'notifications',
  titleKey: 'home.notifications.title',
  order: 10,
  refreshOn: ['notification', 'notification:unread'],
  async load(ctx): Promise<HomeWidgetLoadResult<HomeNotificationItem[]>> {
    const payload = unwrapCommandResult(
      await ctx.command.send('anx.notification.list', { unreadOnly: true, limit: 8 }),
    );
    const items = listFrom(payload, 'notifications')
      .map(toItem)
      .filter((item): item is HomeNotificationItem => item !== null)
      .slice(0, 8);
    return items.length
      ? { status: 'ok', data: items }
      : { status: 'empty', data: [] };
  },
};
