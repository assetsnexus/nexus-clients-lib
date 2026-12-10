import { describe, expect, it } from 'vitest';
import {
  federationBadge,
  isFederatedShare,
  isPendingFederation,
  shareTargetLabel,
  shareTargetOptions,
} from './share';

describe('share helpers', () => {
  it('detects a federated share by target.regionId', () => {
    expect(isFederatedShare({ target: { kind: 'org', orgId: 'o1' } })).toBe(false);
    expect(isFederatedShare({ target: { kind: 'org', orgId: 'o1', regionId: 'eu-west' } })).toBe(true);
    expect(isFederatedShare(null)).toBe(false);
  });

  it('marks a federated share pending until acceptedAt', () => {
    const share = { target: { kind: 'org' as const, orgId: 'o1', regionId: 'eu-west' } };
    expect(isPendingFederation(share)).toBe(true);
    expect(isPendingFederation({ ...share, acceptedAt: new Date() })).toBe(false);
    expect(isPendingFederation({ target: { kind: 'org', orgId: 'o1' } })).toBe(false);
  });

  it('labels local and federated targets', () => {
    expect(shareTargetLabel({ target: { kind: 'user', userId: 'u1' } })).toBe('user u1');
    expect(shareTargetLabel({ target: { kind: 'team' } })).toBe('team');
    expect(
      shareTargetLabel({ target: { kind: 'org', orgId: 'o1', regionId: 'eu-west' } }),
    ).toBe('org o1 · region eu-west');
  });

  it('returns a badge only for federated shares', () => {
    expect(federationBadge({ target: { kind: 'org', orgId: 'o1' } })).toBeNull();
    expect(federationBadge({ target: { kind: 'org', orgId: 'o1', regionId: 'eu-west' } })).toBe(
      'Federated · pending',
    );
    expect(
      federationBadge({
        target: { kind: 'org', orgId: 'o1', regionId: 'eu-west' },
        acceptedAt: new Date(),
      }),
    ).toBe('Federated');
  });

  it('offers every target kind', () => {
    expect(shareTargetOptions().map((o) => o.value)).toEqual([
      'org',
      'user',
      'team',
      'agent',
      'asset_agent',
    ]);
  });
});
