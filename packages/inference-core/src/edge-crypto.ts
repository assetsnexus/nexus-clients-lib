/**
 * Client-side crypto for the E2E edge relay.
 *
 * The edge advertises its relay key algorithm at `GET /v1/e2e/key` (or
 * `/v1/edge/key`). This module seals to that key and opens the sealed response,
 * dispatching on the algorithm:
 *
 * - `p256-hkdf-sha256-aes256gcm` — Web Crypto ECDH P-256 (portable default).
 * - `x25519-hkdf-sha256-aes256gcm` — X25519 via `@noble/curves`.
 * - `ml-kem-768-hkdf-sha256-aes256gcm` — FIPS 203 ML-KEM-768 via
 *   `@noble/post-quantum` (post-quantum).
 *
 * Wire formats match the ANX command envelope:
 * - P-256 / X25519: `base64url(encSpki || iv || tag || ct)`.
 * - ML-KEM-768:     `base64url(mlKemCt || iv || tag || ct)`.
 */

import { x25519 } from '@noble/curves/ed25519.js';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';

export type EdgeAlg =
  | 'p256-hkdf-sha256-aes256gcm'
  | 'x25519-hkdf-sha256-aes256gcm'
  | 'ml-kem-768-hkdf-sha256-aes256gcm';

const VERSION = 'anx-crypto-v1';
const IV_LEN = 12;
const TAG_LEN = 16;
const P256_SPKI_LEN = 91;
const X25519_SPKI_LEN = 44;
const MLKEM768_CT_LEN = 1088;
const MLKEM768_PUBLIC_KEY_LEN = 1184;
/** DER SPKI header for id-alg-ml-kem-768 (OID 2.16.840.1.101.3.4.4.2). */
const MLKEM768_SPKI_PREFIX = new Uint8Array([
  0x30, 0x82, 0x04, 0xb2, 0x30, 0x0b, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04,
  0x04, 0x02, 0x03, 0x82, 0x04, 0xa1, 0x00,
]);

export function isSupportedEdgeAlg(alg: string): alg is EdgeAlg {
  return (
    alg === 'p256-hkdf-sha256-aes256gcm' ||
    alg === 'x25519-hkdf-sha256-aes256gcm' ||
    alg === 'ml-kem-768-hkdf-sha256-aes256gcm'
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function ab(bytes: Uint8Array): ArrayBuffer {
  const out = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(out).set(bytes);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

async function deriveAesKey(shared: Uint8Array, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', ab(shared), 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new ArrayBuffer(0), info: ab(utf8(info)) },
    base,
    256,
  );
  return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function aesSeal(plaintext: string, key: CryptoKey, aad: string): Promise<{ iv: Uint8Array; tag: Uint8Array; ct: Uint8Array }> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: ab(iv), additionalData: ab(utf8(aad)), tagLength: TAG_LEN * 8 },
      key,
      ab(utf8(plaintext)),
    ),
  );
  return {
    iv,
    tag: sealed.slice(sealed.length - TAG_LEN),
    ct: sealed.slice(0, sealed.length - TAG_LEN),
  };
}

async function aesOpen(ct: Uint8Array, tag: Uint8Array, iv: Uint8Array, key: CryptoKey, aad: string): Promise<string> {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ab(iv), additionalData: ab(utf8(aad)), tagLength: TAG_LEN * 8 },
    key,
    ab(concat(ct, tag)),
  );
  return new TextDecoder().decode(plaintext);
}

function mlKemPublicKeyFromSpki(spki: Uint8Array): Uint8Array {
  if (spki.length === MLKEM768_PUBLIC_KEY_LEN) return spki;
  if (spki.length === MLKEM768_SPKI_PREFIX.length + MLKEM768_PUBLIC_KEY_LEN) {
    return spki.slice(MLKEM768_SPKI_PREFIX.length);
  }
  throw new Error(`ML-KEM-768 public key has an unexpected length (${spki.length})`);
}

function mlKemPublicKeyToSpki(raw: Uint8Array): Uint8Array {
  if (raw.length !== MLKEM768_PUBLIC_KEY_LEN) {
    throw new Error(`ML-KEM-768 public key must be ${MLKEM768_PUBLIC_KEY_LEN} bytes`);
  }
  return concat(MLKEM768_SPKI_PREFIX, raw);
}

/** A client key pair for receiving the sealed response. */
export type EdgeClientKey = {
  alg: EdgeAlg;
  /** SPKI DER, base64url — send as `clientPublicKey`. */
  publicKey: string;
  open: (sealed: string, aad: string) => Promise<string>;
};

export async function createEdgeClientKey(alg: EdgeAlg): Promise<EdgeClientKey> {
  if (alg === 'ml-kem-768-hkdf-sha256-aes256gcm') {
    const { publicKey, secretKey } = ml_kem768.keygen();
    return {
      alg,
      publicKey: toBase64Url(mlKemPublicKeyToSpki(publicKey)),
      async open(sealed, aad) {
        const buf = fromBase64Url(sealed);
        if (buf.length < MLKEM768_CT_LEN + IV_LEN + TAG_LEN) {
          throw new Error('sealed response is truncated');
        }
        const ct = buf.slice(0, MLKEM768_CT_LEN);
        const iv = buf.slice(MLKEM768_CT_LEN, MLKEM768_CT_LEN + IV_LEN);
        const tag = buf.slice(MLKEM768_CT_LEN + IV_LEN, MLKEM768_CT_LEN + IV_LEN + TAG_LEN);
        const body = buf.slice(MLKEM768_CT_LEN + IV_LEN + TAG_LEN);
        const shared = ml_kem768.decapsulate(ct, secretKey);
        const key = await deriveAesKey(new Uint8Array(shared), `${VERSION} sealed ${alg} ${aad}`);
        return aesOpen(body, tag, iv, key, aad);
      },
    };
  }

  if (alg === 'x25519-hkdf-sha256-aes256gcm') {
    const secretKey = x25519.utils.randomSecretKey();
    const publicKey = x25519.getPublicKey(secretKey);
    return {
      alg,
      publicKey: toBase64Url(concat(x25519SpkiPrefix(), publicKey)),
      async open(sealed, aad) {
        const buf = fromBase64Url(sealed);
        if (buf.length < X25519_SPKI_LEN + IV_LEN + TAG_LEN) {
          throw new Error('sealed response is truncated');
        }
        const enc = buf.slice(0, X25519_SPKI_LEN);
        const iv = buf.slice(X25519_SPKI_LEN, X25519_SPKI_LEN + IV_LEN);
        const tag = buf.slice(X25519_SPKI_LEN + IV_LEN, X25519_SPKI_LEN + IV_LEN + TAG_LEN);
        const body = buf.slice(X25519_SPKI_LEN + IV_LEN + TAG_LEN);
        const ephemeral = x25519SpkiToRaw(enc);
        const shared = x25519.getSharedSecret(secretKey, ephemeral);
        const key = await deriveAesKey(shared, `${VERSION} sealed ${alg} ${aad}`);
        return aesOpen(body, tag, iv, key, aad);
      },
    };
  }

  // P-256 (default)
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  return {
    alg,
    publicKey: toBase64Url(spki),
    async open(sealed, aad) {
      const buf = fromBase64Url(sealed);
      if (buf.length < P256_SPKI_LEN + IV_LEN + TAG_LEN) {
        throw new Error('sealed response is truncated');
      }
      const enc = buf.slice(0, P256_SPKI_LEN);
      const iv = buf.slice(P256_SPKI_LEN, P256_SPKI_LEN + IV_LEN);
      const tag = buf.slice(P256_SPKI_LEN + IV_LEN, P256_SPKI_LEN + IV_LEN + TAG_LEN);
      const body = buf.slice(P256_SPKI_LEN + IV_LEN + TAG_LEN);
      const ephemeral = await crypto.subtle.importKey(
        'spki',
        ab(enc),
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        [],
      );
      const shared = await crypto.subtle.deriveBits(
        { name: 'ECDH', public: ephemeral },
        pair.privateKey,
        256,
      );
      const key = await deriveAesKey(new Uint8Array(shared), `${VERSION} sealed ${alg} ${aad}`);
      return aesOpen(body, tag, iv, key, aad);
    },
  };
}

/** Seal a request to the edge's relay public key. */
export async function sealEdgeRequest(
  plaintext: string,
  recipientPublicKeyB64: string,
  alg: EdgeAlg,
  aad: string,
): Promise<string> {
  const recipient = fromBase64Url(recipientPublicKeyB64);

  if (alg === 'ml-kem-768-hkdf-sha256-aes256gcm') {
    const raw = mlKemPublicKeyFromSpki(recipient);
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(raw);
    const key = await deriveAesKey(new Uint8Array(sharedSecret), `${VERSION} sealed ${alg} ${aad}`);
    const { iv, tag, ct } = await aesSeal(plaintext, key, aad);
    return toBase64Url(concat(cipherText, iv, tag, ct));
  }

  if (alg === 'x25519-hkdf-sha256-aes256gcm') {
    const recipientRaw = x25519SpkiToRaw(recipient);
    const ephemeralSecret = x25519.utils.randomSecretKey();
    const ephemeralPublic = x25519.getPublicKey(ephemeralSecret);
    const shared = x25519.getSharedSecret(ephemeralSecret, recipientRaw);
    const key = await deriveAesKey(shared, `${VERSION} sealed ${alg} ${aad}`);
    const { iv, tag, ct } = await aesSeal(plaintext, key, aad);
    return toBase64Url(concat(x25519SpkiPrefix(), ephemeralPublic, iv, tag, ct));
  }

  const recipientKey = await crypto.subtle.importKey(
    'spki',
    ab(recipient),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const ephemeral = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: recipientKey },
    ephemeral.privateKey,
    256,
  );
  const key = await deriveAesKey(new Uint8Array(shared), `${VERSION} sealed ${alg} ${aad}`);
  const { iv, tag, ct } = await aesSeal(plaintext, key, aad);
  const enc = new Uint8Array(await crypto.subtle.exportKey('spki', ephemeral.publicKey));
  return toBase64Url(concat(enc, iv, tag, ct));
}

/** DER SPKI header for X25519 (OID 1.3.101.110). */
function x25519SpkiPrefix(): Uint8Array {
  return new Uint8Array([
    0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x03, 0x21, 0x00,
  ]);
}

function x25519SpkiToRaw(spki: Uint8Array): Uint8Array {
  if (spki.length === 32) return spki;
  if (spki.length === X25519_SPKI_LEN) return spki.slice(X25519_SPKI_LEN - 32);
  throw new Error(`X25519 public key has an unexpected length (${spki.length})`);
}
