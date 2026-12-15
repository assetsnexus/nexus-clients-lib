import { describe, expect, it } from 'vitest';
import { NexusClient } from './client.js';
import { utf8 } from './crypto/encoding.js';
import { deriveAad, exportP256PublicKey, generateP256KeyPair, sealSealed } from './crypto/sealed.js';
import type { CryptoClientOptions } from './crypto/types.js';

const ALG = 'p256-hkdf-sha256-aes256gcm' as const;

async function makeCrypto(): Promise<{
  crypto: CryptoClientOptions;
  clientPublic: string;
  regionPublic: string;
}> {
  const client = await generateP256KeyPair();
  const region = await generateP256KeyPair();
  const clientPublic = await exportP256PublicKey(client.publicKey);
  const regionPublic = await exportP256PublicKey(region.publicKey);
  return {
    clientPublic,
    regionPublic,
    crypto: {
      identity: {
        keyId: 'client-key',
        alg: ALG,
        publicKey: clientPublic,
        privateKey: client.privateKey,
      },
      resolver: {
        resolve: async () => null,
        resolveForCommand: async () => ({
          keyId: 'region-key',
          alg: ALG,
          publicKey: regionPublic,
        }),
      },
      enabled: true,
    },
  };
}

describe('NexusClient command crypto', () => {
  it('seals the request and unseals the response', async () => {
    const { crypto, clientPublic } = await makeCrypto();
    let captured: Record<string, unknown> | null = null;

    const client = new NexusClient({
      baseUrl: 'https://region.test',
      crypto,
      transport: {
        async request(input) {
          const envelope = JSON.parse(input.body || '{}') as Record<string, unknown>;
          if (envelope.command === 'anx.crypto.keys.publish') {
            return {
              status: 200,
              headers: new Headers(),
              text: JSON.stringify({ responseCode: 200, responseObject: { ok: true } }),
            };
          }
          captured = envelope;
          const aad = deriveAad(
            String(envelope.command),
            String(envelope.requestId),
          );
          const sealed = await sealSealed(
            utf8(JSON.stringify({ ok: true })),
            clientPublic,
            ALG,
            aad,
          );
          return {
            status: 200,
            headers: new Headers(),
            text: JSON.stringify({
              command: envelope.command,
              requestId: envelope.requestId,
              responseCode: 200,
              crypto: { v: 1, mode: 'sealed', keyId: 'client-key', sealed },
              timestamp: new Date().toISOString(),
            }),
          };
        },
      },
    });

    const result = await client.send('anx.test', { a: 1 }, { crypto: true });
    expect(result.ok).toBe(true);
    if (result.ok && result.kind === 'ok') {
      expect(result.data).toEqual({ ok: true });
    }
    expect(captured).not.toBeNull();
    expect(captured!.payload).toEqual({});
    expect(captured!.crypto).toMatchObject({ v: 1, mode: 'sealed', keyId: 'region-key' });
  });

  it('publishes the identity key once across sealed sends', async () => {
    const { crypto, clientPublic } = await makeCrypto();
    let publishes = 0;
    const client = new NexusClient({
      baseUrl: 'https://region.test',
      crypto,
      transport: {
        async request(input) {
          const envelope = JSON.parse(input.body || '{}') as Record<string, unknown>;
          if (envelope.command === 'anx.crypto.keys.publish') {
            publishes += 1;
            return {
              status: 200,
              headers: new Headers(),
              text: JSON.stringify({ responseCode: 200, responseObject: { ok: true } }),
            };
          }
          const aad = deriveAad(String(envelope.command), String(envelope.requestId));
          const sealed = await sealSealed(utf8(JSON.stringify({ ok: true })), clientPublic, ALG, aad);
          return {
            status: 200,
            headers: new Headers(),
            text: JSON.stringify({
              command: envelope.command,
              requestId: envelope.requestId,
              responseCode: 200,
              crypto: { v: 1, mode: 'sealed', keyId: 'client-key', sealed },
            }),
          };
        },
      },
    });
    await client.send('anx.test', { a: 1 }, { crypto: true });
    await client.send('anx.test', { a: 2 }, { crypto: true });
    expect(publishes).toBe(1);
  });

  it('leaves a plaintext send unchanged', async () => {
    const { crypto } = await makeCrypto();
    let captured: Record<string, unknown> | null = null;

    const client = new NexusClient({
      baseUrl: 'https://region.test',
      crypto: { ...crypto, enabled: false },
      transport: {
        async request(input) {
          captured = JSON.parse(input.body || '{}') as Record<string, unknown>;
          return {
            status: 200,
            headers: new Headers(),
            text: JSON.stringify({ responseCode: 200, responseObject: { ok: true } }),
          };
        },
      },
    });

    const result = await client.send('anx.test', { a: 1 });
    expect(result.ok).toBe(true);
    expect(captured!.payload).toEqual({ a: 1 });
    expect(captured!.crypto).toBeUndefined();
  });

  it('throws CRYPTO_KEY_UNKNOWN when no recipient key is available', async () => {
    const { crypto } = await makeCrypto();
    const client = new NexusClient({
      baseUrl: 'https://region.test',
      crypto: {
        ...crypto,
        resolver: { resolve: async () => null, resolveForCommand: async () => null },
      },
      transport: {
        async request(input) {
          const envelope = JSON.parse(input.body || '{}') as Record<string, unknown>;
          if (envelope.command === 'anx.crypto.keys.publish') {
            return {
              status: 200,
              headers: new Headers(),
              text: JSON.stringify({ responseCode: 200, responseObject: { ok: true } }),
            };
          }
          throw new Error('should not send');
        },
      },
    });
    await expect(client.send('anx.test', { a: 1 }, { crypto: true })).rejects.toMatchObject({
      code: 'CRYPTO_KEY_UNKNOWN',
    });
  });

  it('rejects a non-sealed response', async () => {
    const { crypto } = await makeCrypto();
    const client = new NexusClient({
      baseUrl: 'https://region.test',
      crypto,
      transport: {
        async request() {
          return {
            status: 200,
            headers: new Headers(),
            text: JSON.stringify({
              responseCode: 200,
              crypto: { v: 1, mode: 'session', keyId: 'x', sessionId: 's', seq: 1, ct: 'AAAA' },
            }),
          };
        },
      },
    });
    await expect(client.send('anx.test', { a: 1 }, { crypto: true })).rejects.toMatchObject({
      code: 'CRYPTO_UNSUPPORTED',
    });
  });

  it('rejects a tampered response', async () => {
    const { crypto } = await makeCrypto();
    const client = new NexusClient({
      baseUrl: 'https://region.test',
      crypto,
      transport: {
        async request() {
          return {
            status: 200,
            headers: new Headers(),
            text: JSON.stringify({
              responseCode: 200,
              crypto: { v: 1, mode: 'sealed', keyId: 'client-key', sealed: 'AAAA' },
            }),
          };
        },
      },
    });
    await expect(client.send('anx.test', { a: 1 }, { crypto: true })).rejects.toMatchObject({
      code: 'CRYPTO_INVALID',
    });
  });

  it('refreshes the key and retries once on CRYPTO_KEY_UNKNOWN', async () => {
    const { crypto, clientPublic, regionPublic } = await makeCrypto();
    let attempts = 0;
    const client = new NexusClient({
      baseUrl: 'https://region.test',
      crypto: { ...crypto, resolver: undefined, recipientKeyId: 'region-key' },
      transport: {
        async request(input) {
          const envelope = JSON.parse(input.body || '{}') as Record<string, unknown>;
          if (envelope.command === 'anx.crypto.keys.publish') {
            return {
              status: 200,
              headers: new Headers(),
              text: JSON.stringify({ responseCode: 200, responseObject: { ok: true } }),
            };
          }
          if (envelope.command === 'anx.crypto.keys.get') {
            return {
              status: 200,
              headers: new Headers(),
              text: JSON.stringify({
                responseCode: 200,
                responseObject: { keyId: 'region-key', alg: ALG, publicKey: regionPublic },
              }),
            };
          }
          attempts += 1;
          if (attempts === 1) {
            return {
              status: 400,
              headers: new Headers(),
              text: JSON.stringify({
                responseCode: 400,
                errorObjects: [{ code: 'CRYPTO_KEY_UNKNOWN', message: 'stale' }],
              }),
            };
          }
          const aad = deriveAad(String(envelope.command), String(envelope.requestId));
          const sealed = await sealSealed(
            utf8(JSON.stringify({ ok: true })),
            clientPublic,
            ALG,
            aad,
          );
          return {
            status: 200,
            headers: new Headers(),
            text: JSON.stringify({
              responseCode: 200,
              crypto: { v: 1, mode: 'sealed', keyId: 'client-key', sealed },
            }),
          };
        },
      },
    });
    const result = await client.send('anx.test', { a: 1 }, { crypto: true });
    expect(result.ok).toBe(true);
    expect(attempts).toBe(2);
  });
});
