/**
 * Sealed command-payload crypto.
 *
 * Two algorithms are supported and interoperate with the region/sidecar:
 *
 * - `p256-hkdf-sha256-aes256gcm` — WebCrypto P-256 ECDH + HKDF-SHA256 +
 *   AES-256-GCM. Wire: `base64url(encSpki || iv || tag || ct)`.
 * - `ml-kem-768-hkdf-sha256-aes256gcm` — FIPS 203 ML-KEM-768 (via
 *   `@noble/post-quantum`, which is byte-compatible with Node's
 *   `crypto.encapsulate`/`decapsulate`) + HKDF-SHA256 + AES-256-GCM.
 *   Wire: `base64url(mlKemCt || iv || tag || ct)`.
 *
 * The AAD is derived (`anx-crypto-v1:<command>:<requestId>`), never transmitted.
 */
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { b64url, concat, fromB64url, utf8 } from './encoding.js';
import { CryptoError, type CommandCryptoAlg } from './types.js';

const VERSION = 'anx-crypto-v1';
const IV_LEN = 12;
const TAG_LEN = 16;
const P256_SPKI_LEN = 91;

/** ML-KEM-768 fixed sizes (FIPS 203). */
const MLKEM768_PUBLIC_KEY_LEN = 1184;
const MLKEM768_SECRET_KEY_LEN = 2400;
const MLKEM768_CT_LEN = 1088;
/** DER SPKI header for id-alg-ml-kem-768 (OID 2.16.840.1.101.3.4.4.2). */
const MLKEM768_SPKI_PREFIX = new Uint8Array([
  0x30, 0x82, 0x04, 0xb2, 0x30, 0x0b, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04,
  0x04, 0x02, 0x03, 0x82, 0x04, 0xa1, 0x00,
]);

function subtle(): SubtleCrypto {
  const s = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  if (!s) throw new CryptoError('CRYPTO_UNSUPPORTED', 'WebCrypto is not available');
  return s;
}

function randomBytes(len: number): Uint8Array<ArrayBuffer> {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c?.getRandomValues) throw new CryptoError('CRYPTO_UNSUPPORTED', 'getRandomValues is not available');
  return c.getRandomValues(new Uint8Array(len));
}

export function deriveAad(command: string, requestId: string, explicit?: string): string {
  if (explicit && explicit.trim()) return explicit;
  return `${VERSION}:${command}:${requestId}`;
}

async function importP256Public(spki: string): Promise<CryptoKey> {
  return subtle().importKey(
    'spki',
    fromB64url(spki),
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    [],
  );
}

async function deriveAesKey(shared: BufferSource, info: string): Promise<CryptoKey> {
  const hkdf = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(info) },
    hkdf,
    256,
  );
  return subtle().importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function sealSealed(
  plaintext: Uint8Array<ArrayBuffer>,
  recipientPublicKeySpki: string,
  alg: CommandCryptoAlg,
  aad: string,
): Promise<string> {
  if (alg === 'ml-kem-768-hkdf-sha256-aes256gcm') {
    const raw = mlKemPublicKeyFromSpki(fromB64url(recipientPublicKeySpki));
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(raw);
    const key = await deriveAesKey(new Uint8Array(sharedSecret), `${VERSION} sealed ${alg} ${aad}`);
    const iv = randomBytes(IV_LEN);
    const encrypted = new Uint8Array(
      await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: utf8(aad) }, key, plaintext),
    );
    const ct = encrypted.slice(0, encrypted.length - TAG_LEN);
    const tag = encrypted.slice(encrypted.length - TAG_LEN);
    return b64url(concat([cipherText, iv, tag, ct]));
  }
  if (alg !== 'p256-hkdf-sha256-aes256gcm') {
    throw new CryptoError(
      'CRYPTO_UNSUPPORTED',
      `SDK sealed mode supports P-256 and ML-KEM-768, got ${alg}`,
    );
  }
  const recipient = await importP256Public(recipientPublicKeySpki);
  const ephemeral = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const shared = await subtle().deriveBits(
    { name: 'ECDH', public: recipient },
    ephemeral.privateKey,
    256,
  );
  const key = await deriveAesKey(shared, `${VERSION} sealed ${alg} ${aad}`);
  const iv = randomBytes(IV_LEN);
  const encrypted = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: utf8(aad) }, key, plaintext),
  );
  const ct = encrypted.slice(0, encrypted.length - TAG_LEN);
  const tag = encrypted.slice(encrypted.length - TAG_LEN);
  const encSpki = new Uint8Array(await subtle().exportKey('spki', ephemeral.publicKey));
  return b64url(concat([encSpki, iv, tag, ct]));
}

export async function openSealed(
  sealed: string,
  recipientPrivateKey: CryptoKey | Uint8Array,
  alg: CommandCryptoAlg,
  aad: string,
): Promise<Uint8Array<ArrayBuffer>> {
  if (alg === 'ml-kem-768-hkdf-sha256-aes256gcm') {
    if (!(recipientPrivateKey instanceof Uint8Array)) {
      throw new CryptoError(
        'CRYPTO_UNSUPPORTED',
        'ML-KEM-768 requires the raw secret key (Uint8Array), not a WebCrypto key',
      );
    }
    const buf = fromB64url(sealed);
    if (buf.length < MLKEM768_CT_LEN + IV_LEN + TAG_LEN) {
      throw new CryptoError('CRYPTO_INVALID', 'sealed envelope is truncated');
    }
    const mlKemCt = buf.slice(0, MLKEM768_CT_LEN);
    const iv = buf.slice(MLKEM768_CT_LEN, MLKEM768_CT_LEN + IV_LEN);
    const tag = buf.slice(MLKEM768_CT_LEN + IV_LEN, MLKEM768_CT_LEN + IV_LEN + TAG_LEN);
    const ct = buf.slice(MLKEM768_CT_LEN + IV_LEN + TAG_LEN);
    let sharedSecret: Uint8Array<ArrayBuffer>;
    try {
      sharedSecret = new Uint8Array(ml_kem768.decapsulate(mlKemCt, recipientPrivateKey));
    } catch {
      throw new CryptoError('CRYPTO_INVALID', 'ML-KEM-768 decapsulation failed');
    }
    const key = await deriveAesKey(sharedSecret, `${VERSION} sealed ${alg} ${aad}`);
    try {
      return new Uint8Array(
        await subtle().decrypt(
          { name: 'AES-GCM', iv, additionalData: utf8(aad) },
          key,
          concat([ct, tag]),
        ),
      );
    } catch {
      throw new CryptoError('CRYPTO_INVALID', 'sealed payload failed to decrypt');
    }
  }
  if (alg !== 'p256-hkdf-sha256-aes256gcm') {
    throw new CryptoError(
      'CRYPTO_UNSUPPORTED',
      `SDK sealed mode supports P-256 and ML-KEM-768, got ${alg}`,
    );
  }
  if (recipientPrivateKey instanceof Uint8Array) {
    throw new CryptoError('CRYPTO_UNSUPPORTED', 'P-256 requires a WebCrypto private key');
  }
  const buf = fromB64url(sealed);
  if (buf.length < P256_SPKI_LEN + IV_LEN + TAG_LEN) {
    throw new CryptoError('CRYPTO_INVALID', 'sealed envelope is truncated');
  }
  const encSpki = buf.slice(0, P256_SPKI_LEN);
  const iv = buf.slice(P256_SPKI_LEN, P256_SPKI_LEN + IV_LEN);
  const tag = buf.slice(P256_SPKI_LEN + IV_LEN, P256_SPKI_LEN + IV_LEN + TAG_LEN);
  const ct = buf.slice(P256_SPKI_LEN + IV_LEN + TAG_LEN);
  const ephemeralPublic = await subtle().importKey(
    'spki',
    encSpki,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    [],
  );
  const shared = await subtle().deriveBits(
    { name: 'ECDH', public: ephemeralPublic },
    recipientPrivateKey,
    256,
  );
  const key = await deriveAesKey(shared, `${VERSION} sealed ${alg} ${aad}`);
  try {
    return new Uint8Array(
      await subtle().decrypt(
        { name: 'AES-GCM', iv, additionalData: utf8(aad) },
        key,
        concat([ct, tag]),
      ),
    );
  } catch {
    throw new CryptoError('CRYPTO_INVALID', 'sealed payload failed to decrypt');
  }
}

/** Generate a P-256 keypair for a client that needs to receive sealed responses. */
export async function generateP256KeyPair(): Promise<CryptoKeyPair> {
  return subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
}

/** Export a P-256 public key as base64url SPKI (for `anx.crypto.keys.publish`). */
export async function exportP256PublicKey(publicKey: CryptoKey): Promise<string> {
  return b64url(new Uint8Array(await subtle().exportKey('spki', publicKey)));
}

/** Import a P-256 private key from base64url PKCS8 (for `openSealed`). */
export async function importP256PrivateKey(pkcs8: string): Promise<CryptoKey> {
  return subtle().importKey(
    'pkcs8',
    fromB64url(pkcs8),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
}

/**
 * Wrap a raw ML-KEM-768 public key (1184 bytes) in a DER SPKI so the region's
 * `crypto.createPublicKey({ format: 'spki' })` accepts it.
 */
export function mlKemPublicKeyToSpki(raw: Uint8Array): Uint8Array<ArrayBuffer> {
  if (raw.length !== MLKEM768_PUBLIC_KEY_LEN) {
    throw new CryptoError(
      'CRYPTO_INVALID',
      `ML-KEM-768 public key must be ${MLKEM768_PUBLIC_KEY_LEN} bytes, got ${raw.length}`,
    );
  }
  return concat([MLKEM768_SPKI_PREFIX, raw]);
}

/**
 * Extract the raw ML-KEM-768 public key from a DER SPKI (or pass raw through).
 * Accepts both the 1206-byte SPKI and the 1184-byte raw form.
 */
export function mlKemPublicKeyFromSpki(spki: Uint8Array): Uint8Array<ArrayBuffer> {
  if (spki.length === MLKEM768_PUBLIC_KEY_LEN) return spki as Uint8Array<ArrayBuffer>;
  if (spki.length === MLKEM768_SPKI_PREFIX.length + MLKEM768_PUBLIC_KEY_LEN) {
    return spki.slice(MLKEM768_SPKI_PREFIX.length) as Uint8Array<ArrayBuffer>;
  }
  throw new CryptoError(
    'CRYPTO_INVALID',
    `ML-KEM-768 public key has an unexpected length (${spki.length})`,
  );
}

/**
 * Generate an ML-KEM-768 identity for sealed command responses.
 *
 * Returns the public key as base64url SPKI (publish via
 * `anx.crypto.keys.publish`) and the raw FIPS 203 secret key, which the caller
 * must persist client-side (e.g. via `createMlKemKeyStore`).
 */
export function generateMlKemIdentity(): {
  publicKey: string;
  secretKey: Uint8Array;
  secretKeyB64: string;
} {
  const { publicKey, secretKey } = ml_kem768.keygen();
  if (secretKey.length !== MLKEM768_SECRET_KEY_LEN) {
    throw new CryptoError('CRYPTO_INVALID', 'ML-KEM-768 secret key has an unexpected length');
  }
  return {
    publicKey: b64url(mlKemPublicKeyToSpki(publicKey)),
    secretKey,
    secretKeyB64: b64url(secretKey),
  };
}
