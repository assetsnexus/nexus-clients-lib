import { describe, expect, it, vi } from 'vitest'
import { createAvatarResolver } from './resolver.js'
import { createAvatarCache } from './cache.js'
import type { CommandResult } from '../types.js'

function ok(responseObject: unknown): CommandResult {
  return { ok: true, responseCode: 200, responseObject }
}

describe('createAvatarResolver', () => {
  it('resolves an agent avatar and caches it', async () => {
    const sendCommand = vi.fn(async () => ok({ media: { src: 'https://cdn/agent.png' } }))
    const resolver = createAvatarResolver({ sendCommand, cache: createAvatarCache() })
    expect(await resolver.agentAvatar('ve-1')).toBe('https://cdn/agent.png')
    expect(await resolver.agentAvatar('ve-1')).toBe('https://cdn/agent.png')
    expect(sendCommand).toHaveBeenCalledTimes(1)
    expect(sendCommand).toHaveBeenCalledWith('anx.ai-agents.virtual-employees.media.get', {
      id: 've-1',
      slot: 'profilePicture',
      delivery: 'url',
    })
  })

  it('resolves user and org avatars from the public profile', async () => {
    const sendCommand = vi.fn(async () =>
      ok({
        membership: { publicProfile: { avatar: 'https://cdn/user.png' } },
        org: { logo: 'https://cdn/org.png' },
      }),
    )
    const resolver = createAvatarResolver({ sendCommand, cache: createAvatarCache() })
    expect(await resolver.userAvatar('a@b.com')).toBe('https://cdn/user.png')
    expect(await resolver.orgAvatar('a@b.com')).toBe('https://cdn/org.png')
    // One profile lookup fills both caches.
    expect(sendCommand).toHaveBeenCalledTimes(1)
    expect(sendCommand).toHaveBeenCalledWith('anx.membership.get-public-profile', {
      businessEmail: 'a@b.com',
    })
  })

  it('returns null when the media is empty', async () => {
    const resolver = createAvatarResolver({
      sendCommand: vi.fn(async () => ok({ media: null })),
      cache: createAvatarCache(),
    })
    expect(await resolver.agentAvatar('ve-2')).toBeNull()
  })
})
