import { describe, expect, it } from 'vitest';
import {
  appletCacheScope,
  appletIdentities,
  dedupeBy,
  fanOutIdentities,
  sendAsIdentityKey,
  sortByDateDesc,
} from './identities.js';
import type { HomeIdentityRef, HomeWidgetContext } from './contracts.js';

function ctx(extra: Partial<HomeWidgetContext> = {}): HomeWidgetContext {
  return {
    command: {
      async send() {
        return { ok: true };
      },
    },
    cache: {
      async get() {
        return null;
      },
      async set() {
        return undefined;
      },
    },
    identity: { key: 'u1:private', userId: 'u1' },
    ...extra,
  };
}

const priv: HomeIdentityRef = { key: 'u1:private', label: 'Private', userId: 'u1', kind: 'private' };
const orgA: HomeIdentityRef = { key: 'u1:orgA', label: 'Org A', userId: 'u1', orgId: 'orgA', kind: 'org' };
const orgB: HomeIdentityRef = { key: 'u1:orgB', label: 'Org B', userId: 'u1', orgId: 'orgB', kind: 'org' };

describe('applet identities', () => {
  it('falls back to the active identity when the host sends no list', () => {
    expect(appletIdentities(ctx())).toEqual([
      { key: 'u1:private', label: 'Private', userId: 'u1', orgId: undefined, kind: 'private' },
    ]);
    expect(appletIdentities(ctx({ identity: { key: 'u1:o', userId: 'u1', orgId: 'o' } }))[0].kind).toBe('org');
  });

  it('scopes to org memberships for org-only applets', () => {
    const c = ctx({ identities: [priv, orgA, orgB] });
    expect(appletIdentities(c, 'org').map((i) => i.key)).toEqual(['u1:orgA', 'u1:orgB']);
    expect(appletIdentities(c, 'private').map((i) => i.key)).toEqual(['u1:private']);
    expect(appletIdentities(c, 'all')).toHaveLength(3);
  });

  it('dedupes by key', () => {
    const c = ctx({ identities: [priv, priv, orgA] });
    expect(appletIdentities(c)).toHaveLength(2);
  });

  it('builds a stable cache scope from the identity set', () => {
    expect(appletCacheScope(ctx())).toBe('u1:private');
    expect(appletCacheScope(ctx({ identities: [orgB, priv, orgA] }))).toBe(
      'u1:orgA,u1:orgB,u1:private',
    );
  });

  it('routes a command through the matching identity', async () => {
    const calls: Array<[string, string]> = [];
    const c = ctx({
      identities: [priv, orgA],
      command: {
        async send(command: string) {
          calls.push(['active', command]);
          return {};
        },
      },
      sendAs: async (key: string, command: string) => {
        calls.push([key, command]);
        return {};
      },
    });
    await sendAsIdentityKey(c, 'u1:orgA', 'anx.tasks.list');
    await sendAsIdentityKey(c, 'missing', 'anx.notes.list');
    expect(calls).toEqual([
      ['u1:orgA', 'anx.tasks.list'],
      ['active', 'anx.notes.list'],
    ]);
  });
});

describe('fan-out helpers', () => {
  it('keeps the successful identities when one fails', async () => {
    const out = await fanOutIdentities([orgA, orgB], async (id) => {
      if (id.key === 'u1:orgB') throw new Error('nope');
      return [id.key];
    });
    expect(out.items).toEqual(['u1:orgA']);
    expect(out.failed).toBe(1);
  });

  it('dedupes and sorts newest first', () => {
    const rows = [
      { id: 'a', at: '2026-01-01T00:00:00Z' },
      { id: 'b', at: '2026-02-01T00:00:00Z' },
      { id: 'a', at: '2026-03-01T00:00:00Z' },
    ];
    expect(dedupeBy(rows, (r) => r.id).map((r) => r.id)).toEqual(['a', 'b']);
    expect(sortByDateDesc(rows, (r) => r.at).map((r) => r.id)).toEqual(['a', 'b', 'a']);
  });
});
