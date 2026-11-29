import { describe, expect, it } from 'vitest';
import { resolveLogoUrl, resolvePublicAssetUrl } from './assets.js';
import type { HomeCommandClient } from './contracts.js';

describe('resolvePublicAssetUrl', () => {
  it('passes absolute and bundled URLs through', () => {
    expect(resolvePublicAssetUrl('https://cdn.example/a.png', 'https://r.example')).toBe(
      'https://cdn.example/a.png',
    );
    expect(resolvePublicAssetUrl('/static/img/a.png', 'https://r.example')).toBe(
      '/static/img/a.png',
    );
  });

  it('absolutizes a region-relative asset path', () => {
    expect(resolvePublicAssetUrl('/public-files/oauth2/logo.png', 'https://r.example/')).toBe(
      'https://r.example/public-files/oauth2/logo.png',
    );
    expect(resolvePublicAssetUrl('/ai-agents/ve/1/avatar', 'https://r.example')).toBe(
      'https://r.example/ai-agents/ve/1/avatar',
    );
  });

  it('leaves a path when no base is known', () => {
    expect(resolvePublicAssetUrl('/public-files/a.png')).toBe('/public-files/a.png');
    expect(resolvePublicAssetUrl('')).toBeUndefined();
  });

  it('resolves portal-bundled /static assets against the portal origin', () => {
    expect(
      resolvePublicAssetUrl('/static/img/oauth/app.png', 'https://region.example', 'https://portal.example'),
    ).toBe('https://portal.example/static/img/oauth/app.png');
  });
});

describe('resolveLogoUrl', () => {
  it('resolves a legacy bare file id through anx.file.get-url', async () => {
    const sent: string[] = [];
    const command: HomeCommandClient = {
      async send(cmd: string) {
        sent.push(cmd);
        return { responseCode: 200, responseObject: { url: '/public-files/app.png' } };
      },
    };
    const url = await resolveLogoUrl('a'.repeat(24), {
      baseUrl: 'https://r.example',
      command,
    });
    expect(sent).toEqual(['anx.file.get-url']);
    expect(url).toBe('https://r.example/public-files/app.png');
  });

  it('returns undefined when a file-id lookup fails (renderer shows an initial)', async () => {
    const command: HomeCommandClient = {
      async send() {
        throw new Error('nope');
      },
    };
    expect(
      await resolveLogoUrl('b'.repeat(24), { baseUrl: 'https://r.example', command }),
    ).toBeUndefined();
  });

  it('handles a bfstorage ref', async () => {
    const command: HomeCommandClient = {
      async send() {
        return { responseCode: 200, responseObject: { url: 'https://cdn.example/x.png' } };
      },
    };
    expect(
      await resolveLogoUrl(`bfstorage://w1/${'c'.repeat(24)}`, {
        baseUrl: 'https://r.example',
        command,
      }),
    ).toBe('https://cdn.example/x.png');
  });
});
