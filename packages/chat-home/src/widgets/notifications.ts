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
  /** Org id carried by an `org` source, used to pick the membership logo. */
  sourceOrgId?: string;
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
    sourceOrgId: firstStr(source.orgId, rec.sourceOrgId, rec.recipientOrgId, rec.orgId),
    avatarUrl: firstStr(rec.avatarUrl, source.avatarUrl, asRecord(rec.data).avatarUrl),
    tags: tagsOf(rec),
    deepLink: deepLinkOf(rec),
    appId: firstStr(rec.appId, rec.oauthClientId, source.appId, source.oauthClientId, source.clientId),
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
          portalBaseUrl: ctx.portalBaseUrl,
          command: ctx.command,
        });
        if (url) resolved.set(appId, url);
      } catch {
        // Branding is decorative; a failure must not hide the notification.
      }
    }),
  );
  const identities = ctx.identities ?? [];
  return items.map((item) => {
    if (item.avatarUrl) return item;
    if (item.appId && resolved.has(item.appId)) {
      return { ...item, avatarUrl: resolved.get(item.appId) };
    }
    // Org/user notifications use the same cached membership/owner image the
    // conversation list renders, instead of an email or a second lookup.
    if (item.sourceKind === 'org' && item.sourceOrgId) {
      const hit = identities.find((identity) => identity.orgId === item.sourceOrgId);
      if (hit?.avatarUrl) return { ...item, avatarUrl: hit.avatarUrl };
    }
    if (item.sourceKind === 'user') {
      const hit = identities.find((identity) => identity.kind === 'private');
      if (hit?.avatarUrl) return { ...item, avatarUrl: hit.avatarUrl };
    }
    return item;
  });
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
    let unreadTotal = 0;
    let attentionTotal = 0;
    let failed = 0;
    let firstError: unknown;

    await Promise.all(
      identities.map(async (identity) => {
        try {
          const [latest, unread] = await Promise.all([
            sendAsIdentity(ctx, identity, 'anx.notification.list', { limit: 4 }).then(
              unwrapCommandResult,
            ),
            sendAsIdentity(ctx, identity, 'anx.notification.list', {
              unreadOnly: true,
              limit: 50,
            })
              .then(unwrapCommandResult)
              .catch(() => null),
          ]);
          const rows = listFrom(latest, 'notifications')
            .map(toItem)
            .filter((item): item is HomeNotificationItem => item !== null)
            .map((item) => ({
              ...item,
              identityKey: identity.key,
              identityLabel: identity.label,
            }));
          merged.push(...rows);
          total += num(asRecord(latest).total) ?? rows.length;

          if (unread) {
            const unreadItems = listFrom(unread, 'notifications')
              .map(toItem)
              .filter((item): item is HomeNotificationItem => item !== null);
            unreadTotal += num(asRecord(unread).total) ?? unreadItems.length;
            attentionTotal += unreadItems.filter((item) => item.attention).length;
          } else {
            // The summary call failed: derive a best-effort count from the page.
            unreadTotal += rows.filter((item) => !item.read).length;
            attentionTotal += rows.filter((item) => !item.read && item.attention).length;
          }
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
    const stats = [
      {
        id: 'unread',
        labelKey: 'home.notifications.unread',
        value: unreadTotal,
        tone: 'muted' as const,
      },
      {
        id: 'important',
        labelKey: 'home.notifications.important',
        value: attentionTotal,
        tone: attentionTotal > 0 ? ('warning' as const) : ('muted' as const),
      },
    ];

    if (!hydrated.length) {
      // All identities denied: let the renderer show the grant rail rather than
      // an empty inbox that looks like "no notifications".
      if (firstError && failed === identities.length) throw firstError;
      return { status: 'empty', data: [], total: 0, stats, partial: failed > 0 };
    }
    return {
      status: 'ok',
      data: hydrated,
      total: Math.max(total, hydrated.length),
      stats,
      partial: failed > 0,
    };
  },
};
