import { describe, expect, it } from 'vitest';
import {
  bestCachedRoute,
  clearCachedRoutes,
  readCachedRoutes,
  writeCachedRoutes,
  type CachedRoute,
  type RouteCacheStorage,
} from './route-cache.js';

/** In-memory storage that mirrors the browser API used by the cache. */
class MemoryStorage implements RouteCacheStorage {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  // localStorage-compatible enumeration used by the prefix clear.
  get length(): number {
    return this.map.size;
  }

  key(i: number): string | null {
    return [...this.map.keys()][i] ?? null;
  }
}

describe('route-cache', () => {
  it('round-trips routes for a resource key', () => {
    const storage = new MemoryStorage();
    const routes: CachedRoute[] = [
      { id: 'p2p', score: 0.91, at: 1000 },
      { id: 'lan', score: 0.5, at: 1000 },
    ];
    writeCachedRoutes('asset:a:metrics', routes, { storage, now: () => 1000 });
    const got = readCachedRoutes('asset:a:metrics', { storage, now: () => 1000 });
    expect(got.map((r) => r.id)).toEqual(['p2p', 'lan']);
  });

  it('returns an empty list once the TTL has expired', () => {
    const storage = new MemoryStorage();
    writeCachedRoutes('k', [{ id: 'p2p', at: 0 }], { storage, now: () => 0, ttlMs: 120_000 });
    expect(readCachedRoutes('k', { storage, now: () => 119_999, ttlMs: 120_000 })).toHaveLength(1);
    expect(readCachedRoutes('k', { storage, now: () => 120_001, ttlMs: 120_000 })).toHaveLength(0);
  });

  it('honours a custom key prefix', () => {
    const storage = new MemoryStorage();
    writeCachedRoutes('k', [{ id: 'p2p', at: 0 }], { storage, now: () => 0, keyPrefix: 'x:' });
    expect(storage.getItem('x:k')).toBeTruthy();
    expect(storage.getItem('anx.route-cache:k')).toBeNull();
  });

  it('reads defensively from corrupted / missing entries', () => {
    const storage = new MemoryStorage();
    expect(readCachedRoutes('missing', { storage })).toEqual([]);
    storage.setItem('anx.route-cache:bad', '{not json');
    expect(readCachedRoutes('bad', { storage })).toEqual([]);
    storage.setItem('anx.route-cache:noat', JSON.stringify({ routes: [{ id: 'a' }] }));
    expect(readCachedRoutes('noat', { storage })).toEqual([]);
  });

  it('clearCachedRoutes drops one key or the whole prefix', () => {
    const storage = new MemoryStorage();
    const now = () => 0;
    writeCachedRoutes('a', [{ id: 'p2p', at: 0 }], { storage, now });
    writeCachedRoutes('b', [{ id: 'p2p', at: 0 }], { storage, now });
    clearCachedRoutes('a', { storage });
    expect(readCachedRoutes('a', { storage, now })).toEqual([]);
    expect(readCachedRoutes('b', { storage, now })).toHaveLength(1);
    clearCachedRoutes(undefined, { storage });
    expect(readCachedRoutes('b', { storage, now })).toEqual([]);
  });

  it('tolerates a failing storage backend', () => {
    const broken: RouteCacheStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => writeCachedRoutes('k', [{ id: 'p2p', at: 0 }], { storage: broken })).not.toThrow();
    expect(readCachedRoutes('k', { storage: broken })).toEqual([]);
    expect(() => clearCachedRoutes(undefined, { storage: broken })).not.toThrow();
  });

  it('no-ops when no storage is available', () => {
    writeCachedRoutes('k', [{ id: 'p2p', at: 0 }], { storage: null });
    expect(readCachedRoutes('k', { storage: null })).toEqual([]);
  });

  it('bestCachedRoute picks the highest score', () => {
    expect(bestCachedRoute([])).toBeUndefined();
    const best = bestCachedRoute([
      { id: 'lan', score: 0.4, at: 0 },
      { id: 'p2p', score: 0.9, at: 0 },
      { id: 'relay', at: 0 },
    ]);
    expect(best?.id).toBe('p2p');
  });
});
