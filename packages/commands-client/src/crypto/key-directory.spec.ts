import { describe, expect, it } from 'vitest';
import { createCryptoKeyDirectory } from './key-directory.js';
import { exportP256PublicKey, generateP256KeyPair } from './sealed.js';
import { signRotationStatement } from './trust.js';

function fakeSend(handler: (command: string, payload: any) => any) {
  return async (command: string, payload?: any) => ({ ok: true, data: handler(command, payload) });
}

describe('createCryptoKeyDirectory', () => {
  it('resolves and caches a key', async () => {
    const pair = await generateP256KeyPair();
    const publicKey = await exportP256PublicKey(pair.publicKey);
    let calls = 0;
    const directory = createCryptoKeyDirectory({
      send: fakeSend((command) => {
        if (command === 'anx.crypto.keys.get') {
          calls += 1;
          return { keyId: 'k1', alg: 'p256-hkdf-sha256-aes256gcm', publicKey };
        }
        return {};
      }),
      recipientKeyId: 'k1',
    });
    expect((await directory.resolveForCommand('anx.test'))?.keyId).toBe('k1');
    expect((await directory.resolveForCommand('anx.test'))?.keyId).toBe('k1');
    expect(calls).toBe(1);
  });

  it('returns null on a failed lookup', async () => {
    const directory = createCryptoKeyDirectory({
      send: async () => ({ ok: false, message: 'nope' }),
      recipientKeyId: 'k1',
    });
    expect(await directory.resolveForCommand('anx.test')).toBeNull();
  });

  it('invalidates a cached key', async () => {
    const pair = await generateP256KeyPair();
    const publicKey = await exportP256PublicKey(pair.publicKey);
    let calls = 0;
    const directory = createCryptoKeyDirectory({
      send: fakeSend(() => {
        calls += 1;
        return { keyId: 'k1', alg: 'p256-hkdf-sha256-aes256gcm', publicKey };
      }),
      recipientKeyId: 'k1',
    });
    await directory.resolveForCommand('anx.test');
    directory.invalidate('k1');
    await directory.resolveForCommand('anx.test');
    expect(calls).toBe(2);
  });

  it('evaluates a rotation against the trust store', async () => {
    // The rotation statement is signed with an ECDSA key (not the ECDH device key).
    const oldKey = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    );
    const newPair = await generateP256KeyPair();
    const oldPublic = Buffer.from(
      await crypto.subtle.exportKey('spki', oldKey.publicKey),
    ).toString('base64url');
    const newPublic = await exportP256PublicKey(newPair.publicKey);
    let record: unknown = null;
    const trustStore = {
      async get() {
        return record as never;
      },
      async set(_key: string, value: unknown) {
        record = value;
      },
    };
    const directory = createCryptoKeyDirectory({ send: fakeSend(() => ({})), trustStore });
    expect(
      await directory.evaluateChange({ ownerKey: 'u1', keyId: 'k1', publicKey: oldPublic }),
    ).toBe('tofu');
    const statement = {
      v: 1 as const,
      oldKeyId: 'k1',
      newKeyId: 'k2',
      newAlg: 'p256-hkdf-sha256-aes256gcm' as const,
      newPublicKey: newPublic,
      notBefore: '2026-12-01T00:00:00.000Z',
      notAfter: '2027-12-01T00:00:00.000Z',
    };
    const signature = await signRotationStatement(oldKey.privateKey, statement, 'ec');
    expect(
      await directory.evaluateChange({
        ownerKey: 'u1',
        keyId: 'k2',
        publicKey: newPublic,
        rotationProof: { statement, signature },
        oldPublicKey: oldPublic,
        oldKeyType: 'ec',
      }),
    ).toBe('rotated');
  });
});
