import { asRecord } from './command.js';
import type {
  HomeCache,
  HomeWidgetContext,
  HomeWidgetDefinition,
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

/**
 * Run a loader and guarantee it resolves. A loader that throws becomes a
 * `permission` result when the failure is access-shaped, otherwise `error`.
 * One broken widget must never take down the home.
 */
export async function runHomeWidget<D = unknown>(
  def: HomeWidgetDefinition<D>,
  ctx: HomeWidgetContext,
  opts?: { variant?: string },
): Promise<HomeWidgetResult<D>> {
  const fetchedAt = ctx.now ? ctx.now() : Date.now();
  try {
    const result = await def.load(ctx, opts);
    return { ...result, fetchedAt };
  } catch (error) {
    const gap = normalizePermissionGap(error, def.id);
    if (gap) {
      return {
        status: 'permission',
        gap,
        error: { code: errorCode(error), message: errorMessage(error) },
        fetchedAt,
      };
    }
    return {
      status: 'error',
      error: { code: errorCode(error), message: errorMessage(error) },
      fetchedAt,
    };
  }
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
