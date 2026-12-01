/**
 * Client-side route cache.
 *
 * A fresh page load re-probes every candidate route, so a live stream takes a
 * few seconds to resume. This cache remembers the best routes per resource for
 * a short TTL (2 minutes by default) so a refresh can seed the picker with the
 * previous best route first and restore the stream almost instantly, while the
 * probes refine the ranking in the background.
 *
 * Framework-free; inject a storage + clock for tests / non-browser hosts.
 */

export interface RouteCacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CachedRoute {
  id: string;
  kind?: string;
  url?: string;
  /** Last known score (higher is better). */
  score?: number;
  /** Epoch ms when the route was cached. */
  at: number;
}

export interface RouteCacheOptions {
  /** Cache lifetime. Default 2 minutes. */
  ttlMs?: number;
  /** Storage backend. Default `window.localStorage` when available. */
  storage?: RouteCacheStorage | null;
  /** Key prefix. Default `anx.route-cache:`. */
  keyPrefix?: string;
  now?: () => number;
}

const DEFAULT_TTL_MS = 120_000;
const DEFAULT_PREFIX = 'anx.route-cache:';

function defaultStorage(): RouteCacheStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    // SSR / privacy mode / blocked storage.
  }
  return null;
}

/** Read the fresh cached routes for a resource (empty when none / expired). */
export function readCachedRoutes(
  resourceKey: string,
  opts: RouteCacheOptions = {},
): CachedRoute[] {
  const storage = opts.storage ?? defaultStorage();
  if (!storage || !resourceKey) return [];
  const now = (opts.now ?? Date.now)();
  const ttl = opts.ttlMs ?? DEFAULT_TTL_MS;
  let raw: string | null = null;
  try {
    raw = storage.getItem((opts.keyPrefix ?? DEFAULT_PREFIX) + resourceKey);
  } catch {
    return [];
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { at?: number; routes?: CachedRoute[] };
    if (!parsed || typeof parsed.at !== 'number') return [];
    if (now - parsed.at > ttl) return [];
    return Array.isArray(parsed.routes) ? parsed.routes : [];
  } catch {
    return [];
  }
}

/** Save the routes for a resource. Best-effort (storage quota is ignored). */
export function writeCachedRoutes(
  resourceKey: string,
  routes: CachedRoute[],
  opts: RouteCacheOptions = {},
): void {
  const storage = opts.storage ?? defaultStorage();
  if (!storage || !resourceKey) return;
  const now = (opts.now ?? Date.now)();
  try {
    storage.setItem(
      (opts.keyPrefix ?? DEFAULT_PREFIX) + resourceKey,
      JSON.stringify({ at: now, routes: Array.isArray(routes) ? routes : [] }),
    );
  } catch {
    // Quota / disabled storage — the cache is best-effort.
  }
}

/** Drop one resource's cache (or the whole prefix when no key is given). */
export function clearCachedRoutes(resourceKey?: string, opts: RouteCacheOptions = {}): void {
  const storage = opts.storage ?? defaultStorage();
  if (!storage) return;
  const prefix = opts.keyPrefix ?? DEFAULT_PREFIX;
  try {
    if (resourceKey) {
      storage.removeItem(prefix + resourceKey);
      return;
    }
    // Best-effort prefix clear: collect matching keys when the storage exposes
    // `key`/`length` (localStorage does); otherwise nothing to do.
    const s = storage as RouteCacheStorage & { length?: number; key?: (i: number) => string | null };
    if (typeof s.length !== 'number' || typeof s.key !== 'function') return;
    const keys: string[] = [];
    for (let i = 0; i < s.length; i += 1) {
      const k = s.key(i);
      if (k && k.startsWith(prefix)) keys.push(k);
    }
    for (const k of keys) storage.removeItem(k);
  } catch {
    // best-effort
  }
}

/** The best cached route (highest score), or undefined. */
export function bestCachedRoute(routes: CachedRoute[]): CachedRoute | undefined {
  let best: CachedRoute | undefined;
  for (const r of routes || []) {
    if (!best || (r.score ?? 0) > (best.score ?? 0)) best = r;
  }
  return best;
}
