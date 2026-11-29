import { describe, expect, it } from 'vitest';
import { homeCacheFromAdapter, type KeyValueCacheAdapter } from './adapter.js';

class MapAdapter implements KeyValueCacheAdapter {
  readonly map = new Map<string, string>();
  get(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  set(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('homeCacheFromAdapter', () => {
  it('round-trips a value and strips the TTL envelope', async () => {
    const adapter = new MapAdapter();
    const cache = homeCacheFromAdapter(adapter, { now: () => 1000 });
    await cache.set('k', 'payload', 500);
    expect(await cache.get('k')).toBe('payload');
    const stored = JSON.parse(adapter.map.get('k')!);
    expect(stored.__homeExp).toBe(1500);
  });

  it('expires entries past the TTL', async () => {
    const adapter = new MapAdapter();
    let clock = 1000;
    const cache = homeCacheFromAdapter(adapter, { now: () => clock });
    await cache.set('k', 'payload', 500);
    clock = 1501;
    expect(await cache.get('k')).toBeNull();
  });

  it('accepts a plain value from a foreign writer', async () => {
    const adapter = new MapAdapter();
    adapter.map.set('k', 'plain');
    const cache = homeCacheFromAdapter(adapter);
    expect(await cache.get('k')).toBe('plain');
  });
});
