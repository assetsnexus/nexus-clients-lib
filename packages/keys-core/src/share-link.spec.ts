import { describe, expect, it } from 'vitest';
import {
  SHARE_LINK_DEFAULT_TTL_SECONDS,
  SHARE_LINK_MAX_TTL_SECONDS,
  SHARE_LINK_MIN_TTL_SECONDS,
  canViewShareLink,
  isShareLinkActive,
  recordShareLinkView,
  revokeShareLink,
  shareLinkExpiryFromTtl,
  type GenericShareLink,
} from './share-link';

const NOW = new Date('2026-12-15T12:00:00.000Z');

function link(overrides: Partial<GenericShareLink> = {}): GenericShareLink {
  return {
    shareId: 'sh1',
    objectKind: 'note',
    objectId: 'n1',
    expiresAt: new Date(NOW.getTime() + 60_000),
    viewCount: 0,
    createdAt: NOW,
    createdBy: 'u1',
    ...overrides,
  };
}

describe('shareLinkExpiryFromTtl', () => {
  it('clamps to the min and max', () => {
    expect(shareLinkExpiryFromTtl(1, NOW).getTime()).toBe(
      NOW.getTime() + SHARE_LINK_MIN_TTL_SECONDS * 1000,
    );
    expect(shareLinkExpiryFromTtl(SHARE_LINK_MAX_TTL_SECONDS * 10, NOW).getTime()).toBe(
      NOW.getTime() + SHARE_LINK_MAX_TTL_SECONDS * 1000,
    );
    expect(shareLinkExpiryFromTtl(SHARE_LINK_DEFAULT_TTL_SECONDS, NOW).getTime()).toBe(
      NOW.getTime() + SHARE_LINK_DEFAULT_TTL_SECONDS * 1000,
    );
  });
});

describe('isShareLinkActive', () => {
  it('is active when not revoked, not expired and under the cap', () => {
    expect(isShareLinkActive(link(), NOW)).toBe(true);
  });

  it('is inactive once revoked or expired', () => {
    expect(isShareLinkActive(link({ revokedAt: NOW }), NOW)).toBe(false);
    expect(isShareLinkActive(link({ expiresAt: new Date(NOW.getTime() - 1) }), NOW)).toBe(false);
  });

  it('is inactive at the view cap', () => {
    expect(isShareLinkActive(link({ maxViews: 2, viewCount: 2 }), NOW)).toBe(false);
  });
});

describe('canViewShareLink', () => {
  it('allows anonymous by default and checks the email allowlist', () => {
    expect(canViewShareLink(link(), { authenticated: false }, NOW)).toBe(true);
    const email = link({ audience: 'email', allowedEmails: ['a@example.com'] });
    expect(canViewShareLink(email, { authenticated: false, email: 'A@Example.com' }, NOW)).toBe(true);
    expect(canViewShareLink(email, { authenticated: false, email: 'b@example.com' }, NOW)).toBe(false);
  });
});

describe('recordShareLinkView / revokeShareLink', () => {
  it('increments the view count and throws when inactive', () => {
    expect(recordShareLinkView(link({ viewCount: 1 }), NOW).viewCount).toBe(2);
    expect(() => recordShareLinkView(link({ revokedAt: NOW }), NOW)).toThrow(/not active/);
  });

  it('revokes idempotently', () => {
    const revoked = revokeShareLink(link(), NOW);
    expect(revoked.revokedAt).toBe(NOW);
    expect(revokeShareLink(revoked, new Date(NOW.getTime() + 1000)).revokedAt).toBe(NOW);
  });
});
