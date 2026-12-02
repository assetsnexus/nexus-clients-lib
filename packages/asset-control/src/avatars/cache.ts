/**
 * Avatar URL cache: memory + localStorage, with a TTL.
 *
 * The resolved URL is cached (not the bytes); the browser then caches the image
 * by URL. A signed URL that expires is re-resolved after the TTL.
 */

export type AvatarCache = {
  get(key: string): string | null
  set(key: string, url: string, ttlMs: number): void
  clear(): void
}

const PREFIX = 'anx.avatar.v1.'

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function createAvatarCache(): AvatarCache {
  const memory = new Map<string, { url: string; expiresAt: number }>()
  return {
    get(key) {
      const hit = memory.get(key)
      if (hit && hit.expiresAt > Date.now()) return hit.url
      memory.delete(key)
      const store = storage()
      if (!store) return null
      try {
        const raw = store.getItem(PREFIX + key)
        if (!raw) return null
        const parsed = JSON.parse(raw) as { url: string; expiresAt: number }
        if (parsed.expiresAt > Date.now()) {
          memory.set(key, parsed)
          return parsed.url
        }
        store.removeItem(PREFIX + key)
      } catch {
        /* ignore */
      }
      return null
    },
    set(key, url, ttlMs) {
      const entry = { url, expiresAt: Date.now() + ttlMs }
      memory.set(key, entry)
      const store = storage()
      if (!store) return
      try {
        store.setItem(PREFIX + key, JSON.stringify(entry))
      } catch {
        /* quota */
      }
    },
    clear() {
      memory.clear()
      const store = storage()
      if (!store) return
      try {
        for (let i = store.length - 1; i >= 0; i -= 1) {
          const key = store.key(i)
          if (key && key.startsWith(PREFIX)) store.removeItem(key)
        }
      } catch {
        /* ignore */
      }
    },
  }
}
