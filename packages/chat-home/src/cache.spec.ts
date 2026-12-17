import { describe, expect, it } from 'vitest';
import { HomeCommandError } from './command.js';
import {
  HOME_CACHE_TTL_MS,
  homeCacheKey,
  loadHomeWidget,
  readCachedHomeWidget,
  runHomeWidget,
  writeCachedHomeWidget,
} from './cache.js';
import type {
  HomeCache,
  HomeWidgetContext,
  HomeWidgetDefinition,
  HomeWidgetResult,
} from './contracts.js';

class MemoryHomeCache implements HomeCache {
  readonly entries = new Map<string, { value: string; ttlMs?: number }>();
  async get(key: string): Promise<string | null> {
    return this.entries.get(key)?.value ?? null;
  }
  async set(key: string, value: string, ttlMs?: number): Promise<void> {
    this.entries.set(key, { value, ttlMs });
  }
}

function ctx(cache: HomeCache = new MemoryHomeCache()): HomeWidgetContext {
  return {
    command: { send: async () => ({}) },
    cache,
    identity: { key: 'u1:o1', userId: 'u1', orgId: 'o1' },
    now: () => 1234,
  };
}

function result(overrides: Partial<HomeWidgetResult> = {}): HomeWidgetResult {
  return { status: 'ok', data: [], fetchedAt: 1000, ...overrides };
}

describe('home cache keys', () => {
  it('partitions by widget, identity and variant', () => {
    expect(homeCacheKey('work', 'u1:o1', 'tasks')).toBe('home:work:u1:o1:tasks');
    expect(homeCacheKey('apps', '')).toBe('home:apps:anon');
  });
});

describe('cached payloads', () => {
  it('round-trips a result and skips permission/error results', async () => {
    const cache = new MemoryHomeCache();
    await writeCachedHomeWidget(cache, 'k', result({ data: [1, 2] }));
    expect((await readCachedHomeWidget(cache, 'k'))?.data).toEqual([1, 2]);
    expect(cache.entries.get('k')?.ttlMs).toBe(HOME_CACHE_TTL_MS);

    await writeCachedHomeWidget(
      cache,
      'gap',
      result({ status: 'permission', gap: { kind: 'org_access', message: 'no' } }),
    );
    expect(cache.entries.has('gap')).toBe(false);
    await writeCachedHomeWidget(cache, 'err', result({ status: 'error' }));
    expect(cache.entries.has('err')).toBe(false);
  });

  it('ignores corrupt entries', async () => {
    const cache = new MemoryHomeCache();
    cache.entries.set('bad', { value: '{not-json' });
    expect(await readCachedHomeWidget(cache, 'bad')).toBeNull();
  });
});

describe('runHomeWidget', () => {
  it('stamps fetchedAt and never throws', async () => {
    const def: HomeWidgetDefinition = {
      id: 'x',
      titleKey: 'x',
      load: async () => ({ status: 'empty', data: [] }),
    };
    const out = await runHomeWidget(def, ctx());
    expect(out).toMatchObject({ status: 'empty', fetchedAt: 1234 });
  });

  it('turns an access failure into a permission result', async () => {
    const def: HomeWidgetDefinition = {
      id: 'x',
      titleKey: 'x',
      load: async () => {
        throw new HomeCommandError({
          message: 'Forbidden',
          status: 403,
        });
      },
    };
    const out = await runHomeWidget(def, ctx());
    expect(out.status).toBe('permission');
    expect(out.gap?.kind).toBe('org_access');
  });

  it('keeps a real failure as an error', async () => {
    const def: HomeWidgetDefinition = {
      id: 'x',
      titleKey: 'x',
      load: async () => {
        throw new Error('boom');
      },
    };
    const out = await runHomeWidget(def, ctx());
    expect(out.status).toBe('error');
    expect(out.error?.message).toBe('boom');
  });
});

describe('loadHomeWidget', () => {
  it('returns the cached payload alongside the fresh one and caches the fresh result', async () => {
    const cache = new MemoryHomeCache();
    const key = homeCacheKey('x', 'u1:o1');
    await writeCachedHomeWidget(cache, key, result({ data: ['old'] }));

    let calls = 0;
    const def: HomeWidgetDefinition = {
      id: 'x',
      titleKey: 'x',
      load: async () => {
        calls += 1;
        return { status: 'ok', data: ['new'] };
      },
    };
    const snapshot = await loadHomeWidget(def, ctx(cache));
    expect(snapshot.cached?.data).toEqual(['old']);
    expect(snapshot.fresh.data).toEqual(['new']);
    expect(calls).toBe(1);
    expect((await readCachedHomeWidget(cache, key))?.data).toEqual(['new']);
  });
});

describe('dual rail (app data + Nexus data)', () => {
  function def(load: HomeWidgetDefinition['load']): HomeWidgetDefinition {
    return { id: 'notifications', titleKey: 'home.notifications.title', load };
  }

  it('still shows the app rows when the Nexus rail is denied', async () => {
    const local = async () => ({
      status: 'ok' as const,
      data: [{ id: 'app-1', title: 'Local' }],
      total: 1,
    });
    const widget = def(async () => {
      throw new HomeCommandError({ message: 'COMMAND_NOT_ALLOWED', code: 'COMMAND_NOT_ALLOWED', status: 403 });
    });

    const out = await runHomeWidget(widget, { ...ctx(), local });

    expect(out.status).toBe('ok');
    expect(out.data).toEqual([{ id: 'app-1', title: 'Local' }]);
    expect(out.partial).toBe(true);
    expect(out.providerGaps?.[0]?.provider).toBe('nexus');
    expect(out.providerGaps?.[0]?.gap.kind).toBe('grant');
  });

  it('merges both rails and dedupes by id (Nexus wins)', async () => {
    const local = async () => ({
      status: 'ok' as const,
      data: [
        { id: 'shared', title: 'Local copy' },
        { id: 'app-1', title: 'Local only' },
      ],
      stats: [{ id: 'unread', labelKey: 'home.notifications.unread', value: 1 }],
      total: 2,
    });
    const widget = def(async () => ({
      status: 'ok' as const,
      data: [
        { id: 'shared', title: 'Nexus copy' },
        { id: 'nexus-1', title: 'Nexus only' },
      ],
      stats: [{ id: 'unread', labelKey: 'home.notifications.unread', value: 2 }],
      total: 2,
    }));

    const out = await runHomeWidget(widget, { ...ctx(), local });

    expect(out.status).toBe('ok');
    expect(out.data).toEqual([
      { id: 'shared', title: 'Nexus copy' },
      { id: 'nexus-1', title: 'Nexus only' },
      { id: 'app-1', title: 'Local only' },
    ]);
    expect(out.stats?.find((s) => s.id === 'unread')?.value).toBe(3);
    expect(out.total).toBe(4);
  });

  it('shows the grant prompt when Nexus is denied and there is no local data', async () => {
    const widget = def(async () => {
      throw new HomeCommandError({ message: 'COMMAND_NOT_ALLOWED', code: 'COMMAND_NOT_ALLOWED', status: 403 });
    });

    const out = await runHomeWidget(widget, { ...ctx(), local: async () => null });

    expect(out.status).toBe('permission');
    expect(out.gap?.kind).toBe('grant');
  });

  it('ignores a local loader that throws', async () => {
    const widget = def(async () => ({ status: 'ok' as const, data: [{ id: 'n1' }] }));

    const out = await runHomeWidget(widget, {
      ...ctx(),
      local: async () => {
        throw new Error('local store down');
      },
    });

    expect(out.status).toBe('ok');
    expect(out.data).toEqual([{ id: 'n1' }]);
  });
});
