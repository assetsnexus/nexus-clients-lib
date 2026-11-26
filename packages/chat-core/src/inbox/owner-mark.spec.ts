import { describe, expect, it } from 'vitest';
import { ownerMarkUrl, parseOwnerAttribution, resolveOwnerAvatarUrl } from './owner-mark.js';

describe('owner mark', () => {
  it('parses the server attribution and drops an unknown kind', () => {
    expect(parseOwnerAttribution({ kind: 'user', label: 'Alex', avatarUrl: ' me.png ' })).toEqual({
      kind: 'user',
      label: 'Alex',
      avatarUrl: 'me.png',
    });
    expect(parseOwnerAttribution({ kind: 'team' })).toBeNull();
    expect(parseOwnerAttribution(null)).toBeNull();
  });

  it('shows the server image in the list and does not fall back to the session logo', () => {
    const user = { kind: 'user' as const, label: 'Alex', avatarUrl: 'me.png' };
    expect(ownerMarkUrl({ ownerAttribution: user, showListingIdentity: false })).toBe('me.png');
    expect(
      ownerMarkUrl({
        ownerAttribution: { kind: 'none', label: null, avatarUrl: null },
        listingIdentityLogo: 'session.png',
        showListingIdentity: true,
      }),
    ).toBeNull();
    expect(
      ownerMarkUrl({ listingIdentityLogo: 'session.png', showListingIdentity: true }),
    ).toBe('session.png');
    expect(ownerMarkUrl({ listingIdentityLogo: 'session.png', showListingIdentity: false })).toBeNull();
  });

  it('keeps a host org logo only when the server named an organisation without a picture', () => {
    expect(
      resolveOwnerAvatarUrl({
        ownerAttribution: { kind: 'org', label: 'Acme', avatarUrl: null },
        fallbackUrl: 'logo.png',
      }),
    ).toBe('logo.png');
    expect(
      resolveOwnerAvatarUrl({
        ownerAttribution: { kind: 'none', label: null, avatarUrl: null },
        fallbackUrl: 'logo.png',
      }),
    ).toBeNull();
    expect(
      resolveOwnerAvatarUrl({
        ownerAttribution: { kind: 'user', label: 'Alex', avatarUrl: null },
        fallbackUrl: 'session.png',
      }),
    ).toBeNull();
    expect(resolveOwnerAvatarUrl({ fallbackUrl: 'session.png' })).toBe('session.png');
  });
});
