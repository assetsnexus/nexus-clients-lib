import { describe, expect, it, vi } from 'vitest';
import { createRegionCommandClient } from './createRegionCommandClient';

function jsonResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as unknown as Response;
}

const identity = { userId: 'u1', token: 't' };

describe('createRegionCommandClient crypto', () => {
  it('sends plaintext when no crypto adapter is configured (default)', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ responseCode: 200, responseObject: { ok: true } }));
    const client = createRegionCommandClient({
      apiBaseUrl: 'https://region.example',
      identity,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    const result = (await client.send('anx.test', { a: 1 })) as { ok: boolean };
    expect(result.ok).toBe(true);
    const init = (fetchFn.mock.calls[0] as unknown[])[1] as { body: string };
    const body = JSON.parse(init.body);
    expect(body.crypto).toBeUndefined();
    expect(body.payload).toEqual({ a: 1 });
  });

  it('seals the payload and unseals the response when enabled', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({
        responseCode: 200,
        crypto: { v: 1, mode: 'sealed', keyId: 'k', sealed: 'y' },
      }),
    );
    const crypto = {
      enabled: true,
      seal: vi.fn(async () => ({
        crypto: { v: 1, mode: 'sealed', keyId: 'k', sealed: 'x' },
        payload: {},
      })),
      unseal: vi.fn(async () => ({ ok: true, secret: 7 })),
    };
    const client = createRegionCommandClient({
      apiBaseUrl: 'https://region.example',
      identity,
      fetchFn: fetchFn as unknown as typeof fetch,
      crypto,
    });
    const result = (await client.send('anx.test', { a: 1 })) as {
      ok: boolean;
      data: unknown;
    };
    expect(crypto.seal).toHaveBeenCalledWith('anx.test', { a: 1 }, expect.any(String));
    const init = (fetchFn.mock.calls[0] as unknown[])[1] as { body: string };
    const body = JSON.parse(init.body);
    expect(body.payload).toEqual({});
    expect(body.crypto).toMatchObject({ mode: 'sealed' });
    expect(result.ok).toBe(true);
    expect(result.data).toEqual({ ok: true, secret: 7 });
  });
});
