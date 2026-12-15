import * as crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  KEY_EXPORT_PREFIX,
  openKeyExportArchive,
  sealKeyExportArchive,
  type KeyExportArchivePayload,
} from './archive';

function payload(): KeyExportArchivePayload {
  return {
    version: 1,
    scope: 'user',
    subjectId: 'u1',
    createdAt: new Date('2026-12-15T00:00:00Z').toISOString(),
    keys: [
      { id: 'user-dek:u1', type: 'user-dek', algorithm: 'AES-256-GCM', keyMaterialBase64: 'AAAA' },
    ],
  };
}

describe('key export archive', () => {
  it('round-trips a passphrase (scrypt) archive', () => {
    const archive = sealKeyExportArchive(payload(), { passphrase: 'correct horse' });
    expect(archive.startsWith(`${KEY_EXPORT_PREFIX}:v1:scrypt:`)).toBe(true);
    const opened = openKeyExportArchive(archive, { passphrase: 'correct horse' });
    expect(opened.subjectId).toBe('u1');
    expect(opened.keys).toHaveLength(1);
  });

  it('rejects a wrong passphrase', () => {
    const archive = sealKeyExportArchive(payload(), { passphrase: 'right' });
    expect(() => openKeyExportArchive(archive, { passphrase: 'wrong' })).toThrow();
  });

  it('round-trips an RSA recovery-key archive', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pub = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const priv = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const archive = sealKeyExportArchive(payload(), { recoveryPublicKeyPem: pub });
    expect(archive.startsWith(`${KEY_EXPORT_PREFIX}:v1:rsa:`)).toBe(true);
    const opened = openKeyExportArchive(archive, { privateKeyPem: priv });
    expect(opened.subjectId).toBe('u1');
  });

  it('round-trips an ML-KEM-768 (v2) archive', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ml-kem-768', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const archive = sealKeyExportArchive(payload(), {
      recoveryMlKemPublicKeyPem: publicKey as unknown as string,
    });
    expect(archive.startsWith(`${KEY_EXPORT_PREFIX}:v2:mlkem:`)).toBe(true);
    const opened = openKeyExportArchive(archive, {
      mlKemPrivateKeyPem: privateKey as unknown as string,
    });
    expect(opened.subjectId).toBe('u1');
  });

  it('rejects an unsupported archive', () => {
    expect(() => openKeyExportArchive('not-an-archive', { passphrase: 'x' })).toThrow(
      /unsupported archive/,
    );
  });

  it('requires a recovery key or passphrase to seal', () => {
    expect(() => sealKeyExportArchive(payload(), {})).toThrow(/recovery public key or passphrase/);
  });
});
