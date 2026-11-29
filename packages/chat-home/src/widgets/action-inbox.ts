import type { HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import { asRecord, firstStr, iso, listFrom, unwrapCommandResult } from '../command.js';
import { appletIdentities, dedupeBy, fanOutIdentities, sendAsIdentity } from '../identities.js';

export type HomeActionItem = {
  id: string;
  source: string;
  title: string;
  subtitle?: string;
  urgency?: string;
  priority?: string;
  dueAt?: string;
  deepLink?: string;
  actions: string[];
  identityKey?: string;
  identityLabel?: string;
};

function toItem(raw: unknown): HomeActionItem | null {
  const rec = asRecord(raw);
  const title = firstStr(rec.title);
  if (!title) return null;
  const source = firstStr(rec.source) || 'nexus';
  const id = firstStr(rec.itemId, rec.id, rec._id) || `${source}:${title}`;
  const actions = listFrom(rec, 'actions')
    .map((a) => firstStr(a))
    .filter((a): a is string => Boolean(a));
  return {
    id,
    source,
    title,
    subtitle: firstStr(rec.subtitle),
    urgency: firstStr(rec.urgency),
    priority: firstStr(rec.priority, rec.priorityLabel),
    dueAt: iso(rec.dueAt),
    deepLink: firstStr(rec.deepLink, rec.url),
    actions,
  };
}

/**
 * Pending actions across the modules that publish them (proof requests,
 * security incidents, …). This is the same rail the desktop Approvals tab
 * renders; the home block is a compact summary.
 */
export const actionInboxWidget: HomeWidgetDefinition<HomeActionItem[]> = {
  id: 'action-inbox',
  titleKey: 'home.actions.title',
  order: 50,
  defaultVisible: false,
  refreshOn: ['approval', 'notification', 'security'],
  async load(ctx): Promise<HomeWidgetLoadResult<HomeActionItem[]>> {
    const identities = appletIdentities(ctx, 'all');
    const out = await fanOutIdentities(identities, async (identity) => {
      const payload = unwrapCommandResult(
        await sendAsIdentity(ctx, identity, 'anx.action-inbox.list', { limit: 6 }),
      );
      return listFrom(payload)
        .map(toItem)
        .filter((item): item is HomeActionItem => item !== null)
        .map((item) => ({
          ...item,
          identityKey: identity.key,
          identityLabel: identity.label,
        }));
    });
    const items = dedupeBy(out.items, (item) => `${item.source}:${item.id}`).slice(0, 6);
    if (!items.length && out.failed === identities.length && out.error) throw out.error;
    return items.length
      ? { status: 'ok', data: items, partial: out.failed > 0 }
      : { status: 'empty', data: [], partial: out.failed > 0 };
  },
};
