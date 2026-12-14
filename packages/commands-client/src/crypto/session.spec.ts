import { describe, expect, it } from 'vitest';
import { fromUtf8, utf8 } from './encoding.js';
import {
  deriveSessionKey,
  generateSessionKeyPair,
  openSession,
  sealSession,
} from './session.js';

const AAD = 'anx-crypto-v1 session';

describe('session command crypto (P-256)', () => {
  it('derives the same key on both sides and round-trips a message', async () => {
    const a = await generateSessionKeyPair();
    const b = await generateSessionKeyPair();
    const aKey = await deriveSessionKey(a.privateKey, b.publicKey, AAD);
    const bKey = await deriveSessionKey(b.privateKey, a.publicKey, AAD);

    const ct = await sealSession(utf8('hello'), aKey, 1, AAD);
    expect(fromUtf8(await openSession(ct, bKey, 1, AAD))).toBe('hello');
  });

  it('rejects a replayed sequence number', async () => {
    const a = await generateSessionKeyPair();
    const b = await generateSessionKeyPair();
    const aKey = await deriveSessionKey(a.privateKey, b.publicKey, AAD);
    const bKey = await deriveSessionKey(b.privateKey, a.publicKey, AAD);

    const ct = await sealSession(utf8('hello'), aKey, 1, AAD);
    // A different sequence number derives a different nonce → auth fails.
    await expect(openSession(ct, bKey, 2, AAD)).rejects.toMatchObject({
      code: 'CRYPTO_INVALID',
    });
  });
});
