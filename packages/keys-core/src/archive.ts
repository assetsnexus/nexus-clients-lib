/**
 * Key export archive format (v1 + v2).
 *
 * A user/org key export is an encrypted archive of DEKs, device key envelopes
 * and (later) team/project keys. The server never stores the plaintext.
 *
 * Wire format:
 *   `anxkeyexport:v1:rsa:<wrappedAesKey>:<iv>:<tag>:<ciphertext>`
 *   `anxkeyexport:v1:scrypt:<salt>:<iv>:<tag>:<ciphertext>`
 *   `anxkeyexport:v2:mlkem:<mlKemCiphertext>:<iv>:<tag>:<ciphertext>`
 *
 * - `rsa`: the AES-256-GCM data key is wrapped with the recovery RSA public
 *   key (RSA-OAEP-SHA256).
 * - `scrypt`: the AES-256-GCM data key is derived from a passphrase with
 *   scrypt.
 * - `mlkem`: the AES-256-GCM data key is derived from an ML-KEM-768 shared
 *   secret (HKDF-SHA256). Requires Node 24+.
 *
 * This is standard crypto with no secrets and no internal policy; the authority
 * rules and 2FA metadata stay in the region.
 */
import * as crypto from 'crypto';

export const KEY_EXPORT_PREFIX = 'anxkeyexport';
export const KEY_EXPORT_VERSION = 'v1';
/** v2 adds a post-quantum `mlkem` mode (ML-KEM-768 -> HKDF-SHA256 -> AES-256-GCM). */
export const KEY_EXPORT_VERSION_V2 = 'v2';
const V2_HKDF_INFO = 'anx-key-export-v2';

export type KeyExportScope = 'user' | 'org' | 'region';

export interface KeyExportKey {
  id: string;
  type: string;
  algorithm: string;
  /** Public key material (device keys); safe to include. */
  publicKeyPem?: string;
  /** Region-wrapped key material (opaque). */
  wrappedKey?: string;
  /** Plaintext key material inside the encrypted archive (DEKs only). */
  keyMaterialBase64?: string;
  metadata?: Record<string, unknown>;
}

export interface KeyExportArchivePayload {
  version: 1;
  scope: KeyExportScope;
  subjectId: string;
  createdAt: string;
  keys: KeyExportKey[];
}

export interface SealKeyExportOptions {
  recoveryPublicKeyPem?: string;
  /** ML-KEM-768 recovery public key (SPKI PEM); preferred over RSA when set. */
  recoveryMlKemPublicKeyPem?: string;
  passphrase?: string;
}

export interface OpenKeyExportOptions {
  privateKeyPem?: string;
  /** ML-KEM-768 recovery private key (PKCS#8 PEM) for a v2 `mlkem` archive. */
  mlKemPrivateKeyPem?: string;
  passphrase?: string;
}

const IV_LEN = 12;
const SALT_LEN = 16;
const KEY_LEN = 32;

function validatePayload(payload: KeyExportArchivePayload): void {
  if (!payload || payload.version !== 1) {
    throw new Error('key export: unsupported payload version');
  }
  if (payload.scope !== 'user' && payload.scope !== 'org' && payload.scope !== 'region') {
    throw new Error('key export: invalid scope');
  }
  if (!payload.subjectId) {
    throw new Error('key export: subjectId is required');
  }
  if (!Array.isArray(payload.keys)) {
    throw new Error('key export: keys must be an array');
  }
  for (const key of payload.keys) {
    if (!key?.id || !key?.type || !key?.algorithm) {
      throw new Error('key export: each key needs id, type and algorithm');
    }
  }
}

function encrypt(
  plaintext: Buffer,
  key: Buffer,
): { iv: Buffer; tag: Buffer; ciphertext: Buffer } {
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { iv, tag: cipher.getAuthTag(), ciphertext };
}

function decrypt(ciphertext: Buffer, key: Buffer, iv: Buffer, tag: Buffer): Buffer {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function sealKeyExportArchive(
  payload: KeyExportArchivePayload,
  opts: SealKeyExportOptions,
): string {
  validatePayload(payload);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');

  if (opts.recoveryMlKemPublicKeyPem) {
    const { sharedKey, ciphertext: mlKemCiphertext } = crypto.encapsulate(
      opts.recoveryMlKemPublicKeyPem,
    );
    const key = Buffer.from(
      crypto.hkdfSync('sha256', sharedKey, Buffer.alloc(0), V2_HKDF_INFO, KEY_LEN),
    );
    const { iv, tag, ciphertext } = encrypt(plaintext, key);
    return [
      KEY_EXPORT_PREFIX,
      KEY_EXPORT_VERSION_V2,
      'mlkem',
      mlKemCiphertext.toString('base64'),
      iv.toString('base64'),
      tag.toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  }

  if (opts.recoveryPublicKeyPem) {
    const aesKey = crypto.randomBytes(KEY_LEN);
    const { iv, tag, ciphertext } = encrypt(plaintext, aesKey);
    const wrapped = crypto.publicEncrypt(
      {
        key: opts.recoveryPublicKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      aesKey,
    );
    return [
      KEY_EXPORT_PREFIX,
      KEY_EXPORT_VERSION,
      'rsa',
      wrapped.toString('base64'),
      iv.toString('base64'),
      tag.toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  }

  if (opts.passphrase) {
    const salt = crypto.randomBytes(SALT_LEN);
    const key = crypto.scryptSync(opts.passphrase, salt, KEY_LEN);
    const { iv, tag, ciphertext } = encrypt(plaintext, key);
    return [
      KEY_EXPORT_PREFIX,
      KEY_EXPORT_VERSION,
      'scrypt',
      salt.toString('base64'),
      iv.toString('base64'),
      tag.toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  }

  throw new Error('key export: a recovery public key or passphrase is required');
}

export function openKeyExportArchive(
  archive: string,
  opts: OpenKeyExportOptions,
): KeyExportArchivePayload {
  const parts = String(archive || '').split(':');
  if (
    parts.length !== 7 ||
    parts[0] !== KEY_EXPORT_PREFIX ||
    (parts[1] !== KEY_EXPORT_VERSION && parts[1] !== KEY_EXPORT_VERSION_V2)
  ) {
    throw new Error('key export: unsupported archive');
  }

  const mode = parts[2];
  const iv = Buffer.from(parts[4], 'base64');
  const tag = Buffer.from(parts[5], 'base64');
  const ciphertext = Buffer.from(parts[6], 'base64');

  let key: Buffer;
  if (mode === 'mlkem') {
    if (!opts.mlKemPrivateKeyPem) throw new Error('key export: ML-KEM private key is required');
    const sharedKey = crypto.decapsulate(
      opts.mlKemPrivateKeyPem,
      Buffer.from(parts[3], 'base64'),
    );
    key = Buffer.from(
      crypto.hkdfSync('sha256', sharedKey, Buffer.alloc(0), V2_HKDF_INFO, KEY_LEN),
    );
  } else if (mode === 'rsa') {
    if (!opts.privateKeyPem) throw new Error('key export: private key is required');
    key = crypto.privateDecrypt(
      {
        key: opts.privateKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      Buffer.from(parts[3], 'base64'),
    );
  } else if (mode === 'scrypt') {
    if (!opts.passphrase) throw new Error('key export: passphrase is required');
    const salt = Buffer.from(parts[3], 'base64');
    key = crypto.scryptSync(opts.passphrase, salt, KEY_LEN);
  } else {
    throw new Error('key export: unsupported archive mode');
  }

  const plaintext = decrypt(ciphertext, key, iv, tag);
  const payload = JSON.parse(plaintext.toString('utf8')) as KeyExportArchivePayload;
  validatePayload(payload);
  return payload;
}
