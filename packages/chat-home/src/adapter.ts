import type { HomeCache } from './contracts.js';

/**
 * The subset of a durable key/value adapter the dashboard can share with the
 * chat cache (`ChatCacheAdapter` matches this structurally).
 */
export type KeyValueCacheAdapter = {
  get(key: string): Promise<string | null> | string | null;
  set(key: string, value: string): Promise<void> | void;
};

type Envelope = { v: string; __homeExp?: number };

/**
 * Wrap a host cache adapter as a `HomeCache`.
 *
 * The chat adapter has no TTL, so the TTL lives in a small JSON envelope and is
 * checked on read. This keeps dashboard payloads on the same durable cache (and
 * eviction) as the conversation cache instead of adding a second store.
 */
export function homeCacheFromAdapter(
  adapter: KeyValueCacheAdapter,
  opts?: { now?: () => number; defaultTtlMs?: number },
): HomeCache {
  const now = opts?.now ?? (() => Date.now());
  return {
    async get(key: string): Promise<string | null> {
      const raw = await adapter.get(key);
      if (raw == null) return null;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && typeof (parsed as Envelope).v === 'string') {
          const exp = (parsed as Envelope).__homeExp;
          if (typeof exp === 'number' && exp > 0 && exp <= now()) return null;
          return (parsed as Envelope).v;
        }
      } catch {
        // Legacy / foreign value: treat it as the payload itself.
      }
      return raw;
    },
    async set(key: string, value: string, ttlMs?: number): Promise<void> {
      const ttl = ttlMs ?? opts?.defaultTtlMs ?? 0;
      const envelope: Envelope = {
        v: value,
        ...(ttl > 0 ? { __homeExp: now() + ttl } : {}),
      };
      await adapter.set(key, JSON.stringify(envelope));
    },
  };
}
