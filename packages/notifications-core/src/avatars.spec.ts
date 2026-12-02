import { describe, expect, it } from 'vitest';
import { hydrateNotificationAvatars, inferNotificationSource } from './avatars.js';

describe('inferNotificationSource', () => {
  it('uses the explicit source when present', () => {
    expect(inferNotificationSource({ source: { kind: 'asset', assetId: 'a1' } })).toEqual({
      kind: 'asset',
      assetId: 'a1',
    });
  });

  it('infers an asset source from data.assetInstanceId', () => {
    expect(inferNotificationSource({ data: { assetInstanceId: 'a1' } })).toEqual({
      kind: 'asset',
      assetId: 'a1',
    });
  });

  it('recovers the asset id from data when the source is kind-only', () => {
    expect(
      inferNotificationSource({ source: { kind: 'asset' }, data: { assetInstanceId: 'a9' } }),
    ).toEqual({ kind: 'asset', assetId: 'a9' });
  });

  it('falls back to system', () => {
    expect(inferNotificationSource({})).toEqual({ kind: 'system' });
  });
});

describe('hydrateNotificationAvatars', () => {
  it('resolves an asset avatar through the instance blueprint thumbnail', async () => {
    const rows = await hydrateNotificationAvatars(
      [{ id: 'n1', source: { kind: 'asset', assetId: 'a1' } }],
      {
        async getAssetInstance(assetId) {
          return assetId === 'a1' ? { blueprintId: 'bp1' } : null;
        },
        async getBlueprintMedia(blueprintId, slot) {
          return blueprintId === 'bp1' && slot === 'thumbnail'
            ? { src: 'https://cdn.example/bp1.png' }
            : null;
        },
      },
    );
    expect(rows[0].avatarUrl).toBe('https://cdn.example/bp1.png');
    expect(rows[0].sourceKind).toBe('asset');
    expect(rows[0].sourceLabel).toBe('Asset');
  });

  it('resolves an asset avatar from an explicit blueprintId without a lookup', async () => {
    let lookedUp = false;
    const rows = await hydrateNotificationAvatars(
      [{ id: 'n1', source: { kind: 'asset', blueprintId: 'bp2' } }],
      {
        async getAssetInstance() {
          lookedUp = true;
          return null;
        },
        async getBlueprintMedia() {
          return { src: 'https://cdn.example/bp2.png' };
        },
      },
    );
    expect(lookedUp).toBe(false);
    expect(rows[0].avatarUrl).toBe('https://cdn.example/bp2.png');
  });

  it('falls back to the region branding for system rows', async () => {
    const rows = await hydrateNotificationAvatars(
      [{ id: 'n1', source: { kind: 'system' } }],
      {
        async getRegionBranding() {
          return { logo: 'https://cdn.example/region.png', name: 'Nexus' };
        },
      },
    );
    expect(rows[0].avatarUrl).toBe('https://cdn.example/region.png');
    expect(rows[0].sourceLabel).toBe('Nexus');
  });

  it('leaves the avatar empty when no loader can resolve it', async () => {
    const rows = await hydrateNotificationAvatars(
      [{ id: 'n1', source: { kind: 'asset', assetId: 'a1' } }],
      {},
    );
    expect(rows[0].avatarUrl).toBe('');
    expect(rows[0].sourceKind).toBe('asset');
  });

  it('uses the asset name as the originator label', async () => {
    const rows = await hydrateNotificationAvatars(
      [{ id: 'n1', source: { kind: 'asset', assetId: 'a1' } }],
      {
        async getAssetInstance() {
          return { blueprintId: 'bp1', name: 'RaspTank' };
        },
        async getBlueprintMedia() {
          return { src: 'https://cdn.example/bp1.png' };
        },
      },
    );
    expect(rows[0].sourceLabel).toBe('RaspTank');
    expect(rows[0].avatarUrl).toBe('https://cdn.example/bp1.png');
  });

  it('falls back to the generic asset label when the name is missing', async () => {
    const rows = await hydrateNotificationAvatars(
      [{ id: 'n1', source: { kind: 'asset', assetId: 'a1' } }],
      {
        async getAssetInstance() {
          return { blueprintId: 'bp1' };
        },
      },
    );
    expect(rows[0].sourceLabel).toBe('Asset');
  });

  it('uses the agent name as the originator label', async () => {
    const rows = await hydrateNotificationAvatars(
      [{ id: 'n1', source: { kind: 'ai_employee', virtualEmployeeId: 've1' } }],
      {
        async getVirtualEmployee() {
          return { name: 'Rune' };
        },
        async getVirtualEmployeeMedia() {
          return { src: 'https://cdn.example/ve1.png' };
        },
      },
    );
    expect(rows[0].sourceLabel).toBe('Rune');
    expect(rows[0].avatarUrl).toBe('https://cdn.example/ve1.png');
  });

  it('keeps the generic agent label when the name lookup fails', async () => {
    const rows = await hydrateNotificationAvatars(
      [{ id: 'n1', source: { kind: 'ai_employee', virtualEmployeeId: 've1' } }],
      {
        async getVirtualEmployee() {
          throw new Error('lookup failed');
        },
      },
    );
    expect(rows[0].sourceLabel).toBe('AI agent');
    expect(rows[0].avatarUrl).toBe('');
  });
});
