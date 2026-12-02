import type { CommandSender } from '../types.js'
import { createAvatarCache, type AvatarCache } from './cache.js'

export type AvatarSlot = 'profilePicture' | 'avatar' | 'thumbnail'

export type AvatarResolverOptions = {
  /** Region command sender (desktop: bridge.sendCommand; web: fetch /command). */
  sendCommand: CommandSender
  cache?: AvatarCache
  /** Cache TTL for a resolved URL (default 24 h). */
  ttlMs?: number
}

export type AvatarResolver = {
  /** Resolve an agent's avatar URL (cached). */
  agentAvatar(employeeId: string, slot?: AvatarSlot): Promise<string | null>
  /** Resolve a user's avatar URL by business email (cached). */
  userAvatar(businessEmail: string): Promise<string | null>
  /** Resolve an org's logo URL by business email (cached). */
  orgAvatar(businessEmail: string): Promise<string | null>
  clear(): void
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000

function mediaSrc(responseObject: unknown): string | null {
  const media = (responseObject as { media?: { src?: string } | null } | null)?.media
  return typeof media?.src === 'string' && media.src ? media.src : null
}

/**
 * Resolve agent / user / org avatar URLs through the existing region commands,
 * caching the resolved URL in memory + localStorage so the same client does not
 * re-resolve (or re-fetch the bytes) on every render.
 *
 * - Agent: `anx.ai-agents.virtual-employees.media.get` (`delivery: 'url'`).
 * - User/org: `anx.membership.get-public-profile` (keyed by business email;
 *   `publicProfile.avatar` / `org.logo`, respecting `avatarVisible`).
 */
export function createAvatarResolver(options: AvatarResolverOptions): AvatarResolver {
  const cache = options.cache || createAvatarCache()
  const ttl = options.ttlMs ?? DEFAULT_TTL_MS

  async function agentAvatar(employeeId: string, slot: AvatarSlot = 'profilePicture'): Promise<string | null> {
    const id = String(employeeId || '').trim()
    if (!id) return null
    const key = `agent:${id}:${slot}`
    const hit = cache.get(key)
    if (hit) return hit
    const res = await options.sendCommand('anx.ai-agents.virtual-employees.media.get', {
      id,
      slot,
      delivery: 'url',
    })
    const src = mediaSrc(res.responseObject)
    if (src) cache.set(key, src, ttl)
    return src
  }

  async function profile(businessEmail: string): Promise<{ avatar: string | null; logo: string | null }> {
    const email = String(businessEmail || '').trim().toLowerCase()
    if (!email) return { avatar: null, logo: null }
    const res = await options.sendCommand('anx.membership.get-public-profile', { businessEmail: email })
    const body = (res.responseObject || {}) as {
      membership?: { publicProfile?: { avatar?: string } }
      org?: { logo?: string }
    }
    const avatar = body.membership?.publicProfile?.avatar || null
    const logo = body.org?.logo || null
    if (avatar) cache.set(`user:${email}`, avatar, ttl)
    if (logo) cache.set(`org:${email}`, logo, ttl)
    return { avatar, logo }
  }

  async function userAvatar(businessEmail: string): Promise<string | null> {
    const email = String(businessEmail || '').trim().toLowerCase()
    if (!email) return null
    const hit = cache.get(`user:${email}`)
    if (hit) return hit
    return (await profile(email)).avatar
  }

  async function orgAvatar(businessEmail: string): Promise<string | null> {
    const email = String(businessEmail || '').trim().toLowerCase()
    if (!email) return null
    const hit = cache.get(`org:${email}`)
    if (hit) return hit
    return (await profile(email)).logo
  }

  return {
    agentAvatar,
    userAvatar,
    orgAvatar,
    clear: () => cache.clear(),
  }
}
