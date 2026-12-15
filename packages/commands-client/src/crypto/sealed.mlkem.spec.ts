import { describe, expect, it } from 'vitest';
import * as nodeCrypto from 'node:crypto';
import { fromUtf8, utf8 } from './encoding.js';
import {
  deriveAad,
  generateMlKemIdentity,
  mlKemPublicKeyFromSpki,
  mlKemPublicKeyToSpki,
  openSealed,
  sealSealed,
} from './sealed.js';

const ALG = 'ml-kem-768-hkdf-sha256-aes256gcm' as const;

describe('sealed command crypto (ML-KEM-768)', () => {
  it('round-trips a payload', async () => {
    const identity = generateMlKemIdentity();
    const aad = deriveAad('anx.test', 'req-1');
    const sealed = await sealSealed(utf8('hello pq'), identity.publicKey, ALG, aad);
    expect(sealed).not.toContain('hello');
    const opened = await openSealed(sealed, identity.secretKey, ALG, aad);
    expect(fromUtf8(opened)).toBe('hello pq');
  });

  it('produces a different ciphertext each time', async () => {
    const identity = generateMlKemIdentity();
    const aad = deriveAad('anx.test', 'req-1');
    const a = await sealSealed(utf8('same'), identity.publicKey, ALG, aad);
    const b = await sealSealed(utf8('same'), identity.publicKey, ALG, aad);
    expect(a).not.toBe(b);
  });

  it('rejects a tampered ciphertext', async () => {
    const identity = generateMlKemIdentity();
    const aad = deriveAad('anx.test', 'req-1');
    const sealed = await sealSealed(utf8('secret'), identity.publicKey, ALG, aad);
    const bytes = Buffer.from(sealed, 'base64url');
    bytes[bytes.length - 1] ^= 0xff;
    await expect(
      openSealed(bytes.toString('base64url'), identity.secretKey, ALG, aad),
    ).rejects.toMatchObject({ code: 'CRYPTO_INVALID' });
  });

  it('rejects the wrong secret key', async () => {
    const identity = generateMlKemIdentity();
    const other = generateMlKemIdentity();
    const aad = deriveAad('anx.test', 'req-1');
    const sealed = await sealSealed(utf8('secret'), identity.publicKey, ALG, aad);
    await expect(openSealed(sealed, other.secretKey, ALG, aad)).rejects.toMatchObject({
      code: 'CRYPTO_INVALID',
    });
  });

  it('rejects a mismatched AAD', async () => {
    const identity = generateMlKemIdentity();
    const sealed = await sealSealed(
      utf8('secret'),
      identity.publicKey,
      ALG,
      deriveAad('anx.test', 'req-1'),
    );
    await expect(
      openSealed(sealed, identity.secretKey, ALG, deriveAad('anx.test', 'req-2')),
    ).rejects.toMatchObject({ code: 'CRYPTO_INVALID' });
  });

  it('rejects a WebCrypto key for ML-KEM', async () => {
    const identity = generateMlKemIdentity();
    const aad = deriveAad('anx.test', 'req-1');
    const sealed = await sealSealed(utf8('secret'), identity.publicKey, ALG, aad);
    const fakeKey = {} as unknown as CryptoKey;
    await expect(openSealed(sealed, fakeKey, ALG, aad)).rejects.toMatchObject({
      code: 'CRYPTO_UNSUPPORTED',
    });
  });

  it('wraps and unwraps the SPKI header', () => {
    const identity = generateMlKemIdentity();
    const spki = Buffer.from(identity.publicKey, 'base64url');
    expect(spki.length).toBe(1206);
    const raw = mlKemPublicKeyFromSpki(new Uint8Array(spki));
    expect(raw.length).toBe(1184);
    const rewrapped = mlKemPublicKeyToSpki(raw);
    expect(Buffer.compare(Buffer.from(rewrapped), spki)).toBe(0);
  });

  it('interops with Node crypto: SDK seals, region (Node) opens', async () => {
    // The region generates an ML-KEM keypair with Node's crypto and publishes
    // the SPKI. The SDK seals to it; the region decapsulates.
    const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync('ml-kem-768');
    const regionSpki = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
    const aad = deriveAad('anx.test', 'req-1');
    const sealed = await sealSealed(
      utf8('to-region'),
      regionSpki.toString('base64url'),
      ALG,
      aad,
    );
    // Mirror the region's openSealed for ML-KEM.
    const buf = Buffer.from(sealed, 'base64url');
    const MLKEM_CT = 1088;
    const IV = 12;
    const TAG = 16;
    const mlKemCt = buf.subarray(0, MLKEM_CT);
    const iv = buf.subarray(MLKEM_CT, MLKEM_CT + IV);
    const tag = buf.subarray(MLKEM_CT + IV, MLKEM_CT + IV + TAG);
    const ct = buf.subarray(MLKEM_CT + IV + TAG);
    const shared = nodeCrypto.decapsulate(privateKey, mlKemCt);
    const key = Buffer.from(
      nodeCrypto.hkdfSync(
        'sha256',
        shared,
        Buffer.alloc(0),
        Buffer.from(`anx-crypto-v1 sealed ${ALG} ${aad}`),
        32,
      ),
    );
    const decipher = nodeCrypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ct), decipher.final()]);
    expect(plaintext.toString('utf8')).toBe('to-region');
  });

  it('interops with Node crypto: region (Node) seals, SDK opens', async () => {
    const identity = generateMlKemIdentity();
    const spki = Buffer.from(identity.publicKey, 'base64url');
    const regionPub = nodeCrypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
    const aad = deriveAad('anx.test', 'req-2');
    const { sharedKey, ciphertext } = nodeCrypto.encapsulate(regionPub);
    const key = Buffer.from(
      nodeCrypto.hkdfSync(
        'sha256',
        sharedKey,
        Buffer.alloc(0),
        Buffer.from(`anx-crypto-v1 sealed ${ALG} ${aad}`),
        32,
      ),
    );
    const iv = nodeCrypto.randomBytes(12);
    const cipher = nodeCrypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const ct = Buffer.concat([cipher.update(Buffer.from('to-client', 'utf8')), cipher.final()]);
    const tag = cipher.getAuthTag();
    const sealed = Buffer.concat([ciphertext, iv, tag, ct]).toString('base64url');
    const opened = await openSealed(sealed, identity.secretKey, ALG, aad);
    expect(fromUtf8(opened)).toBe('to-client');
  });
});
