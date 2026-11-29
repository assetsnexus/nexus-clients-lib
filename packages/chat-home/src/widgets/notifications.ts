import type {
  HomeWidgetContext,
  HomeWidgetDefinition,
  HomeWidgetItemAction,
  HomeWidgetLoadResult,
} from '../contracts.js';
import {
  asRecord,
  firstStr,
  iso,
  listFrom,
  num,
  str,
  unwrapCommandResult,
} from '../command.js';
import { resolveLogoUrl } from '../assets.js';
import {
  appletIdentities,
  dedupeBy,
  sendAsIdentity,
  sendAsIdentityKey,
  sortByDateDesc,
} from '../identities.js';

export type HomeNotificationItem = {
  id: string;
  title: string;
  body?: string;
  createdAt?: string;
  read: boolean;
  priority?: string;
  type?: string;
  urgent?: boolean;
  /** Priority rank >= `high`, or explicitly urgent — the shell badge counts these. */
  attention?: boolean;
  sourceLabel?: string;
  sourceKind?: string;
  avatarUrl?: string;
  tags?: string[];
  deepLink?: string;
  appId?: string;
  actionCount?: number;
  /** Identity (private context / org membership) the row came from. */
  identityKey?: string;
  identityLabel?: string;
};

const DEEP_LINK_KEYS = ['deepLink', 'deep_link', 'url', 'link', 'href'];
const PRIORITY_RANK: Record<string, number> = {
  lowest: 0,
  low: 1,
  normal: 2,
  high: 3,
  highest: 4,
};

/** True when an unread notification is at or above the `high`/warning band. */
export function notificationNeedsAttention(
  priority: string | undefined,
  urgent?: boolean,
): boolean {
  if (urgent) return true;
  return (PRIORITY_RANK[(priority ?? 'normal').toLowerCase()] ?? 0) >= PRIORITY_RANK.high;
}

function deepLinkOf(rec: Record<string, unknown>): string | undefined {
  for (const container of [rec, asRecord(rec.data), asRecord(rec.presentation), asRecord(rec.meta)]) {
    for (const key of DEEP_LINK_KEYS) {
      const hit = firstStr(container[key]);
      if (hit) return hit;
    }
  }
  return undefined;
}

function tagsOf(rec: Record<string, unknown>): string[] | undefined {
  const tags = listFrom(rec, 'tags')
    .map((tag) => str(tag))
    .filter((tag): tag is string => Boolean(tag));
  return tags.length ? tags : undefined;
}

function toItem(raw: unknown): HomeNotificationItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.id, rec._id, rec.notificationId);
  const title = firstStr(rec.title);
  if (!id || !title) return null;
  const actions = listFrom(rec, 'actions');
  const source = asRecord(rec.source);
  const priority = str(rec.priority);
  return {
    id,
    title,
    body: str(rec.body),
    createdAt: iso(rec.createdAt),
    read: Boolean(rec.readAt) || rec.read === true,
    priority,
    type: str(rec.type),
    urgent: rec.urgent === true,
    attention: notificationNeedsAttention(priority, rec.urgent === true),
    sourceLabel: firstStr(rec.sourceLabel, source.label, source.name),
    sourceKind: firstStr(rec.sourceKind, source.kind),
    avatarUrl: firstStr(rec.avatarUrl, source.avatarUrl, asRecord(rec.data).avatarUrl),
    tags: tagsOf(rec),
    deepLink: deepLinkOf(rec),
    appId: firstStr(rec.oauthClientId, source.oauthClientId, source.clientId),
    actionCount: actions.length || undefined,
  };
}

/**
 * Resolve the sender avatar for the (at most 4) visible rows. Source ids are
 * all the region sends; the client hydrates them the same way the portal does
 * (`public-branding` → logo ref → region-absolute URL). A missing logo stays
 * `undefined` so the renderer shows a kind icon instead of a broken image.
 */
async function hydrateSourceAvatars(
  items: HomeNotificationItem[],
  ctx: HomeWidgetContext,
): Promise<HomeNotificationItem[]> {
  const appIds = Array.from(
    new Set(items.map((item) => item.appId).filter((id): id is string => Boolean(id))),
  );
  if (!appIds.length) return items;
  const resolved = new Map<string, string>();
  await Promise.all(
    appIds.map(async (appId) => {
      try {
        const body = asRecord(
          unwrapCommandResult(
            await ctx.command.send('anx.oauth2.client.public-branding', { clientId: appId }),
          ),
        );
        const url = await resolveLogoUrl(firstStr(body.logoFileRef, body.logoUrl), {
          baseUrl: ctx.publicFilesBaseUrl,
          command: ctx.command,
        });
        if (url) resolved.set(appId, url);
      } catch {
        // Branding is decorative; a failure must not hide the notification.
      }
    }),
  );
  if (!resolved.size) return items;
  return items.map((item) =>
    item.appId && !item.avatarUrl && resolved.has(item.appId)
      ? { ...item, avatarUrl: resolved.get(item.appId) }
      : item,
  );
}

function markReadAction(item: HomeNotificationItem): HomeWidgetItemAction[] {
  if (item.read) return [];
  return [
    {
      id: 'mark-read',
      titleKey: 'home.notifications.markRead',
      async perform(ctx) {
        await sendAsIdentityKey(ctx, item.identityKey, 'anx.notification.mark-read', {
          notificationId: item.id,
        });
      },
    },
  ];
}

/**
 * Latest notifications across every identity the client manages (private + org
 * memberships), portal-style (priority badge, source, body, mark read). Only the
 * newest four are shown; `total` drives the renderer's "Show all" footer.
 */
export const notificationsWidget: HomeWidgetDefinition<HomeNotificationItem[]> = {
  id: 'notifications',
  titleKey: 'home.notifications.title',
  order: 10,
  refreshOn: ['notification', 'notification:unread'],
  itemActions: (item) => markReadAction(item as HomeNotificationItem),
  async load(ctx): Promise<HomeWidgetLoadResult<HomeNotificationItem[]>> {
    const identities = appletIdentities(ctx, 'all');
    const merged: HomeNotificationItem[] = [];
    let total = 0;
    let failed = 0;
    let firstError: unknown;

    await Promise.all(
      identities.map(async (identity) => {
        try {
          const payload = unwrapCommandResult(
            await sendAsIdentity(ctx, identity, 'anx.notification.list', { limit: 4 }),
          );
          const rows = listFrom(payload, 'notifications')
            .map(toItem)
            .filter((item): item is HomeNotificationItem => item !== null)
            .map((item) => ({
              ...item,
              identityKey: identity.key,
              identityLabel: identity.label,
            }));
          merged.push(...rows);
          total += num(asRecord(payload).total) ?? rows.length;
        } catch (error) {
          failed += 1;
          if (!firstError) firstError = error;
        }
      }),
    );

    const items = sortByDateDesc(
      dedupeBy(merged, (item) => item.id),
      (item) => item.createdAt,
    ).slice(0, 4);
    const hydrated = await hydrateSourceAvatars(items, ctx);

    if (!hydrated.length) {
      // All identities denied: let the renderer show the grant rail rather than
      // an empty inbox that looks like "no notifications".
      if (firstError && failed === identities.length) throw firstError;
      return { status: 'empty', data: [], total: 0, partial: failed > 0 };
    }
    return {
      status: 'ok',
      data: hydrated,
      total: Math.max(total, hydrated.length),
      partial: failed > 0,
    };
  },
};
