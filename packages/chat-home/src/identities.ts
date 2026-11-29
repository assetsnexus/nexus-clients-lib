import type { HomeIdentityRef, HomeWidgetContext } from './contracts.js';

export type AppletIdentityScope = 'all' | 'private' | 'org';

/** Dedupe by key, keeping the first occurrence. */
function dedupeIdentities(rows: HomeIdentityRef[]): HomeIdentityRef[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (!row?.key || seen.has(row.key)) return false;
    seen.add(row.key);
    return true;
  });
}

/**
 * Identities an applet should query.
 *
 * Nexus clients manage several identities at once: the private context plus one
 * per org membership. A personal-only client has no `identities` list, so the
 * active identity is the single fallback (never "no org → nothing").
 */
export function appletIdentities(
  ctx: HomeWidgetContext,
  scope: AppletIdentityScope = 'all',
): HomeIdentityRef[] {
  const all = ctx.identities?.length
    ? ctx.identities
    : [
        {
          key: ctx.identity.key,
          label: ctx.identity.orgId ? 'Organisation' : 'Private',
          userId: ctx.identity.userId,
          orgId: ctx.identity.orgId,
          kind: ctx.identity.orgId ? ('org' as const) : ('private' as const),
        },
      ];
  const filtered =
    scope === 'all'
      ? all
      : all.filter((row) =>
          scope === 'org' ? row.kind === 'org' || Boolean(row.orgId) : row.kind === 'private' && !row.orgId,
        );
  return dedupeIdentities(filtered);
}

/** Stable cache scope for a multi-identity applet result. */
export function appletCacheScope(ctx: HomeWidgetContext): string {
  const rows = ctx.identities?.length ? ctx.identities : [];
  if (!rows.length) return ctx.identity.key;
  return rows.map((row) => row.key).sort().join(',');
}

/** Run a command as one identity. Falls back to the active client. */
export async function sendAsIdentity(
  ctx: HomeWidgetContext,
  identity: HomeIdentityRef,
  command: string,
  payload?: Record<string, unknown>,
): Promise<unknown> {
  if (ctx.sendAs) return ctx.sendAs(identity.key, command, payload);
  return ctx.command.send(command, payload);
}

/** Run a command as the identity with `key` (falls back to the active client). */
export async function sendAsIdentityKey(
  ctx: HomeWidgetContext,
  identityKey: string | undefined,
  command: string,
  payload?: Record<string, unknown>,
): Promise<unknown> {
  const hit = identityKey ? ctx.identities?.find((row) => row.key === identityKey) : undefined;
  if (hit) return sendAsIdentity(ctx, hit, command, payload);
  return ctx.command.send(command, payload);
}

/**
 * Fan a loader out over several identities. One failing identity never hides
 * the others; `failed` lets the applet report a partial answer.
 */
export async function fanOutIdentities<T>(
  identities: HomeIdentityRef[],
  load: (identity: HomeIdentityRef) => Promise<T[]>,
): Promise<{ items: T[]; failed: number; error?: unknown }> {
  const settled = await Promise.all(
    identities.map(async (identity) => {
      try {
        return { ok: true as const, items: await load(identity) };
      } catch (error) {
        return { ok: false as const, items: [] as T[], error };
      }
    }),
  );
  return {
    items: settled.flatMap((row) => row.items),
    failed: settled.filter((row) => !row.ok).length,
    error: settled.find((row) => !row.ok)?.error,
  };
}

/** Dedupe merged rows by a stable id, keeping the first. */
export function dedupeBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const id = key(item);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Sort newest first by an ISO date accessor. */
export function sortByDateDesc<T>(items: T[], date: (item: T) => string | undefined): T[] {
  return [...items].sort((a, b) => {
    const at = Date.parse(date(a) ?? '');
    const bt = Date.parse(date(b) ?? '');
    if (Number.isNaN(at) && Number.isNaN(bt)) return 0;
    if (Number.isNaN(at)) return 1;
    if (Number.isNaN(bt)) return -1;
    return bt - at;
  });
}
