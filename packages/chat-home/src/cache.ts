import { asRecord } from './command.js';
import type {
  HomeCache,
  HomeWidgetContext,
  HomeWidgetDefinition,
  HomeWidgetLoadResult,
  HomeWidgetResult,
  HomeWidgetSnapshot,
} from './contracts.js';
import { errorCode, errorMessage, normalizePermissionGap } from './permissions.js';

/**
 * Client-side TTL for dashboard payloads. Deliberately longer than a chat turn:
 * the home is a summary surface, and every widget has an explicit refresh path.
 */
export const HOME_CACHE_TTL_MS = 5 * 60 * 1000;

export function homeCacheKey(
  widgetId: string,
  identityKey: string,
  variant?: string,
): string {
  const base = `home:${widgetId}:${identityKey || 'anon'}`;
  return variant ? `${base}:${variant}` : base;
}

function isWidgetResult(value: unknown): value is HomeWidgetResult {
  const rec = asRecord(value);
  return (
    typeof rec.status === 'string' &&
    ['ok', 'empty', 'permission', 'error'].includes(rec.status as string)
  );
}

/** Read a cached widget payload. Corrupt/legacy entries degrade to `null`. */
export async function readCachedHomeWidget<D = unknown>(
  cache: HomeCache,
  key: string,
): Promise<HomeWidgetResult<D> | null> {
  let raw: string | null;
  try {
    raw = await cache.get(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return isWidgetResult(parsed) ? (parsed as HomeWidgetResult<D>) : null;
  } catch {
    return null;
  }
}

/**
 * Persist a payload. Permission gaps and errors are never cached: a just-granted
 * permission must become visible immediately.
 */
export async function writeCachedHomeWidget<D = unknown>(
  cache: HomeCache,
  key: string,
  result: HomeWidgetResult<D>,
  ttlMs: number = HOME_CACHE_TTL_MS,
): Promise<void> {
  if (result.status === 'permission' || result.status === 'error') return;
  try {
    await cache.set(key, JSON.stringify(result), ttlMs);
  } catch {
    // A cache write is an optimization; never fail the dashboard.
  }
}

function hasRows(result: HomeWidgetLoadResult | null): result is HomeWidgetLoadResult {
  if (!result || result.status !== 'ok') return false;
  if (Array.isArray(result.data)) return result.data.length > 0;
  return result.data != null;
}

function mergeStats(
  a: HomeWidgetResult['stats'],
  b: HomeWidgetResult['stats'],
): HomeWidgetResult['stats'] {
  const byId = new Map<string, NonNullable<HomeWidgetResult['stats']>[number]>();
  for (const stat of [...(a ?? []), ...(b ?? [])]) {
    const prev = byId.get(stat.id);
    byId.set(stat.id, prev ? { ...prev, value: prev.value + stat.value } : stat);
  }
  return [...byId.values()];
}

/**
 * Merge the Nexus rail and the app's own rail. Rows are concatenated and
 * deduped by `id` (Nexus wins a duplicate); stats are summed. The two rails
 * describe the same entity type, so the host returns the widget's item shape.
 */
function mergeWidgetResults<D>(
  nexus: HomeWidgetResult<D>,
  local: HomeWidgetLoadResult,
  fetchedAt: number,
): HomeWidgetResult<D> {
  const nexusData = nexus.data;
  const localData = local.data;
  let data: unknown;
  if (Array.isArray(nexusData) && Array.isArray(localData)) {
    const seen = new Set<unknown>();
    const merged: unknown[] = [];
    for (const item of [...nexusData, ...localData]) {
      const id = item && typeof item === 'object' ? (item as { id?: unknown }).id : undefined;
      if (id != null) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      merged.push(item);
    }
    data = merged;
  } else {
    data = nexusData ?? localData;
  }
  const nexusTotal = nexus.total ?? (Array.isArray(nexusData) ? nexusData.length : 0);
  const localTotal = local.total ?? (Array.isArray(localData) ? localData.length : 0);
  return {
    ...nexus,
    status: 'ok',
    data: data as D,
    stats: mergeStats(nexus.stats, local.stats),
    total: nexusTotal + localTotal,
    partial: Boolean(nexus.partial || local.partial),
    providerGaps: [...(nexus.providerGaps ?? []), ...(local.providerGaps ?? [])],
    fetchedAt,
  };
}

/**
 * Run a loader and guarantee it resolves. A loader that throws becomes a
 * `permission` result when the failure is access-shaped, otherwise `error`.
 * One broken widget must never take down the home.
 *
 * Dual rail: when the host supplies `ctx.local`, the app's own rows are loaded
 * alongside the Nexus rail. If Nexus is denied but the local rail answers, the
 * widget renders the local rows with `partial: true` and a `providerGaps` entry
 * instead of a bare grant prompt.
 */
export async function runHomeWidget<D = unknown>(
  def: HomeWidgetDefinition<D>,
  ctx: HomeWidgetContext,
  opts?: { variant?: string },
): Promise<HomeWidgetResult<D>> {
  const fetchedAt = ctx.now ? ctx.now() : Date.now();
  const localPromise = ctx.local
    ? Promise.resolve()
        .then(() => ctx.local!(def.id, opts))
        .catch(() => null)
    : null;
  let nexus: HomeWidgetResult<D> | null = null;
  let nexusError: unknown = null;
  try {
    nexus = { ...(await def.load(ctx, opts)), fetchedAt };
  } catch (error) {
    nexusError = error;
  }
  const local = localPromise ? await localPromise : null;

  if (nexus) {
    if (nexus.status === 'permission' && hasRows(local)) {
      return {
        ...(local as HomeWidgetResult<D>),
        status: 'ok',
        partial: true,
        providerGaps: [
          ...(local.providerGaps ?? []),
          ...(nexus.gap ? [{ provider: 'nexus', gap: nexus.gap }] : []),
        ],
        fetchedAt,
      };
    }
    return hasRows(local) ? mergeWidgetResults(nexus, local, fetchedAt) : nexus;
  }

  const gap = normalizePermissionGap(nexusError, def.id);
  if (hasRows(local)) {
    return {
      ...(local as HomeWidgetResult<D>),
      status: 'ok',
      partial: true,
      providerGaps: [
        ...(local.providerGaps ?? []),
        ...(gap ? [{ provider: 'nexus', gap }] : []),
      ],
      fetchedAt,
    };
  }
  if (gap) {
    return {
      status: 'permission',
      gap,
      error: { code: errorCode(nexusError), message: errorMessage(nexusError) },
      fetchedAt,
    };
  }
  return {
    status: 'error',
    error: { code: errorCode(nexusError), message: errorMessage(nexusError) },
    fetchedAt,
  };
}

/**
 * Stale-while-revalidate: returns the cached payload (for an instant paint)
 * plus the freshly loaded one. Renderers show `cached` first when present.
 */
export async function loadHomeWidget<D = unknown>(
  def: HomeWidgetDefinition<D>,
  ctx: HomeWidgetContext,
  opts?: { variant?: string; ttlMs?: number },
): Promise<HomeWidgetSnapshot<D>> {
  const cacheKey = homeCacheKey(def.id, ctx.identity.key, opts?.variant);
  const cached = await readCachedHomeWidget<D>(ctx.cache, cacheKey);
  const fresh = await runHomeWidget(def, ctx, opts);
  await writeCachedHomeWidget(ctx.cache, cacheKey, fresh, opts?.ttlMs);
  return { cached, fresh, cacheKey };
}
