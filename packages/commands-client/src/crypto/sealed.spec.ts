import { describe, expect, it } from 'vitest';
import { fromUtf8, utf8 } from './encoding.js';
import {
  deriveAad,
  exportP256PublicKey,
  generateP256KeyPair,
  openSealed,
  sealSealed,
} from './sealed.js';

const ALG = 'p256-hkdf-sha256-aes256gcm' as const;

describe('sealed command crypto (P-256)', () => {
  it('round-trips a payload', async () => {
    const recipient = await generateP256KeyPair();
    const publicKey = await exportP256PublicKey(recipient.publicKey);
    const aad = deriveAad('anx.test', 'req-1');
    const sealed = await sealSealed(utf8('hello'), publicKey, ALG, aad);
    expect(sealed).not.toContain('hello');
    const opened = await openSealed(sealed, recipient.privateKey, ALG, aad);
    expect(fromUtf8(opened)).toBe('hello');
  });

  it('produces a different ciphertext each time', async () => {
    const recipient = await generateP256KeyPair();
    const publicKey = await exportP256PublicKey(recipient.publicKey);
    const aad = deriveAad('anx.test', 'req-1');
    const a = await sealSealed(utf8('same'), publicKey, ALG, aad);
    const b = await sealSealed(utf8('same'), publicKey, ALG, aad);
    expect(a).not.toBe(b);
  });

  it('rejects a tampered ciphertext', async () => {
    const recipient = await generateP256KeyPair();
    const publicKey = await exportP256PublicKey(recipient.publicKey);
    const aad = deriveAad('anx.test', 'req-1');
    const sealed = await sealSealed(utf8('secret'), publicKey, ALG, aad);
    const bytes = Buffer.from(sealed, 'base64url');
    bytes[bytes.length - 1] ^= 0xff;
    await expect(
      openSealed(bytes.toString('base64url'), recipient.privateKey, ALG, aad),
    ).rejects.toMatchObject({ code: 'CRYPTO_INVALID' });
  });

  it('rejects the wrong private key', async () => {
    const recipient = await generateP256KeyPair();
    const other = await generateP256KeyPair();
    const publicKey = await exportP256PublicKey(recipient.publicKey);
    const aad = deriveAad('anx.test', 'req-1');
    const sealed = await sealSealed(utf8('secret'), publicKey, ALG, aad);
    await expect(
      openSealed(sealed, other.privateKey, ALG, aad),
    ).rejects.toMatchObject({ code: 'CRYPTO_INVALID' });
  });

  it('rejects a mismatched AAD', async () => {
    const recipient = await generateP256KeyPair();
    const publicKey = await exportP256PublicKey(recipient.publicKey);
    const sealed = await sealSealed(
      utf8('secret'),
      publicKey,
      ALG,
      deriveAad('anx.test', 'req-1'),
    );
    await expect(
      openSealed(sealed, recipient.privateKey, ALG, deriveAad('anx.test', 'req-2')),
    ).rejects.toMatchObject({ code: 'CRYPTO_INVALID' });
  });

  it('rejects a non-P-256 algorithm', async () => {
    const recipient = await generateP256KeyPair();
    const publicKey = await exportP256PublicKey(recipient.publicKey);
    await expect(
      sealSealed(utf8('x'), publicKey, 'x25519-hkdf-sha256-aes256gcm', 'aad'),
    ).rejects.toMatchObject({ code: 'CRYPTO_UNSUPPORTED' });
  });
});
