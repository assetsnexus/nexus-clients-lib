import { describe, expect, it } from 'vitest';
import { exportP256PublicKey, generateP256KeyPair } from './sealed.js';
import {
  evaluateTrustState,
  fingerprintPublicKey,
  signRotationStatement,
  verifyRotationStatement,
} from './trust.js';
import type { CryptoRotationStatement } from './types.js';

describe('key-change trust', () => {
  it('first seen is tofu', () => {
    expect(evaluateTrustState({ newKeyId: 'k1', newFingerprint: 'f1' })).toBe('tofu');
  });

  it('same key stays tofu', () => {
    expect(
      evaluateTrustState({
        previousKeyId: 'k1',
        previousFingerprint: 'f1',
        newKeyId: 'k1',
        newFingerprint: 'f1',
      }),
    ).toBe('tofu');
  });

  it('a valid rotation proof is rotated', () => {
    expect(
      evaluateTrustState({
        previousKeyId: 'k1',
        previousFingerprint: 'f1',
        newKeyId: 'k2',
        newFingerprint: 'f2',
        rotationProofValid: true,
      }),
    ).toBe('rotated');
  });

  it('an unproven change is changed', () => {
    expect(
      evaluateTrustState({
        previousKeyId: 'k1',
        previousFingerprint: 'f1',
        newKeyId: 'k2',
        newFingerprint: 'f2',
      }),
    ).toBe('changed');
  });

  it('revoked wins', () => {
    expect(
      evaluateTrustState({
        previousKeyId: 'k1',
        previousFingerprint: 'f1',
        newKeyId: 'k2',
        newFingerprint: 'f2',
        revoked: true,
      }),
    ).toBe('revoked');
  });

  it('fingerprints a public key stably', async () => {
    const pair = await generateP256KeyPair();
    const spki = await exportP256PublicKey(pair.publicKey);
    expect(await fingerprintPublicKey(spki)).toBe(await fingerprintPublicKey(spki));
    expect(await fingerprintPublicKey(spki)).not.toBe('');
  });

  it('signs and verifies a rotation statement with an EC key', async () => {
    const old = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    );
    const next = await generateP256KeyPair();
    const statement: CryptoRotationStatement = {
      v: 1,
      oldKeyId: 'old',
      newKeyId: 'new',
      newAlg: 'p256-hkdf-sha256-aes256gcm',
      newPublicKey: await exportP256PublicKey(next.publicKey),
      notBefore: '2026-12-01T00:00:00.000Z',
      notAfter: '2027-12-01T00:00:00.000Z',
    };
    const signature = await signRotationStatement(old.privateKey, statement, 'ec');
    const oldSpki = Buffer.from(
      await crypto.subtle.exportKey('spki', old.publicKey),
    ).toString('base64url');
    expect(
      await verifyRotationStatement(oldSpki, { statement, signature }, 'ec'),
    ).toBe(true);
    expect(
      await verifyRotationStatement(
        oldSpki,
        { statement: { ...statement, newKeyId: 'tampered' }, signature },
        'ec',
      ),
    ).toBe(false);
  });
});
