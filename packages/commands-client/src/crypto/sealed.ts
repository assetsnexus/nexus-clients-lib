/**
 * Sealed command-payload crypto (WebCrypto P-256 ECDH + HKDF-SHA256 + AES-256-GCM).
 *
 * Wire: `base64url(encSpki || iv || tag || ct)`, matching the region/sidecar
 * `sealed` block. The AAD is derived (`anx-crypto-v1:<command>:<requestId>`).
 */
import { b64url, concat, fromB64url, utf8 } from './encoding.js';
import { CryptoError, type CommandCryptoAlg } from './types.js';

const VERSION = 'anx-crypto-v1';
const IV_LEN = 12;
const TAG_LEN = 16;
const P256_SPKI_LEN = 91;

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

async function deriveAesKey(shared: ArrayBuffer, info: string): Promise<CryptoKey> {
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
  if (alg !== 'p256-hkdf-sha256-aes256gcm') {
    throw new CryptoError('CRYPTO_UNSUPPORTED', `SDK sealed mode supports P-256 only, got ${alg}`);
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
  recipientPrivateKey: CryptoKey,
  alg: CommandCryptoAlg,
  aad: string,
): Promise<Uint8Array<ArrayBuffer>> {
  if (alg !== 'p256-hkdf-sha256-aes256gcm') {
    throw new CryptoError('CRYPTO_UNSUPPORTED', `SDK sealed mode supports P-256 only, got ${alg}`);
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
