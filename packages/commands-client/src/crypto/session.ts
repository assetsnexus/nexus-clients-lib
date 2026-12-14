/**
 * Session command-payload crypto (WebCrypto P-256 ECDH + HKDF-SHA256 + AES-256-GCM).
 *
 * Handshake: both sides generate an ephemeral P-256 keypair, exchange the
 * public keys, and derive the same session key from their own private key and
 * the peer's public key. After that, every message carries only
 * `{ sessionId, seq, ct }`; the nonce is derived from `seq`, so no IV is
 * transmitted. Wire: `base64url(tag || ct)`.
 */
import { b64url, concat, fromB64url, utf8 } from './encoding.js';
import { CryptoError } from './types.js';

const VERSION = 'anx-crypto-v1';
const TAG_LEN = 16;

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

function sessionNonce(seq: number): Uint8Array<ArrayBuffer> {
  const nonce = new Uint8Array(12);
  const view = new DataView(nonce.buffer);
  view.setBigUint64(4, BigInt(seq), false);
  return nonce;
}

export interface SessionKeyPair {
  /** This side's ephemeral public key (base64url SPKI) for the peer. */
  publicKey: string;
  privateKey: CryptoKey;
}

/** Generate this side's ephemeral session keypair. */
export async function generateSessionKeyPair(): Promise<SessionKeyPair> {
  const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const publicKey = b64url(new Uint8Array(await subtle().exportKey('spki', pair.publicKey)));
  return { publicKey, privateKey: pair.privateKey };
}

/** Derive the session key from this side's private key and the peer's public key. */
export async function deriveSessionKey(
  ownPrivateKey: CryptoKey,
  peerPublicKeySpki: string,
  aad: string,
): Promise<CryptoKey> {
  const peer = await subtle().importKey(
    'spki',
    fromB64url(peerPublicKeySpki),
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    [],
  );
  const shared = await subtle().deriveBits(
    { name: 'ECDH', public: peer },
    ownPrivateKey,
    256,
  );
  const hkdf = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: utf8(`${VERSION} session ${aad}`),
    },
    hkdf,
    256,
  );
  return subtle().importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function sealSession(
  plaintext: Uint8Array<ArrayBuffer>,
  key: CryptoKey,
  seq: number,
  aad: string,
): Promise<string> {
  const encrypted = new Uint8Array(
    await subtle().encrypt(
      { name: 'AES-GCM', iv: sessionNonce(seq), additionalData: utf8(aad) },
      key,
      plaintext,
    ),
  );
  const ct = encrypted.slice(0, encrypted.length - TAG_LEN);
  const tag = encrypted.slice(encrypted.length - TAG_LEN);
  return b64url(concat([tag, ct]));
}

export async function openSession(
  ct: string,
  key: CryptoKey,
  seq: number,
  aad: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const buf = fromB64url(ct);
  if (buf.length < TAG_LEN) throw new CryptoError('CRYPTO_INVALID', 'session ciphertext is truncated');
  const tag = buf.slice(0, TAG_LEN);
  const ciphertext = buf.slice(TAG_LEN);
  try {
    return new Uint8Array(
      await subtle().decrypt(
        { name: 'AES-GCM', iv: sessionNonce(seq), additionalData: utf8(aad) },
        key,
        concat([ciphertext, tag]),
      ),
    );
  } catch {
    throw new CryptoError('CRYPTO_INVALID', 'session payload failed to decrypt');
  }
}

/** Generate a session id (UUID when available). */
export function newSessionId(): string {
  const uuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID;
  if (typeof uuid === 'function') return uuid();
  return b64url(randomBytes(16));
}
