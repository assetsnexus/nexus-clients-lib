/**
 * Key-change trust helpers (SDK side).
 *
 * Mirrors the region/sidecar `evaluateTrustState`: a provable rotation
 * (`rotated`) auto-updates; an unproven change (`changed`) warns; a revoked key
 * blocks. The rotation statement is signed by the old key.
 */
import { b64url, fromB64url, utf8 } from './encoding.js';
import {
  CryptoError,
  type CryptoRotationProof,
  type CryptoRotationStatement,
  type TrustState,
} from './types.js';

function subtle(): SubtleCrypto {
  const s = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  if (!s) throw new CryptoError('CRYPTO_UNSUPPORTED', 'WebCrypto is not available');
  return s;
}

function canonicalJson(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      return Object.keys(v as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((acc, key) => {
          acc[key] = sort((v as Record<string, unknown>)[key]);
          return acc;
        }, {});
    }
    return v;
  };
  return JSON.stringify(sort(value));
}

export function evaluateTrustState(input: {
  previousKeyId?: string | null;
  previousFingerprint?: string | null;
  newKeyId: string;
  newFingerprint: string;
  revoked?: boolean;
  rotationProofValid?: boolean;
}): TrustState {
  if (input.revoked) return 'revoked';
  if (!input.previousKeyId && !input.previousFingerprint) return 'tofu';
  if (
    input.previousKeyId === input.newKeyId &&
    input.previousFingerprint === input.newFingerprint
  ) {
    return 'tofu';
  }
  if (input.rotationProofValid) return 'rotated';
  return 'changed';
}

export async function fingerprintPublicKey(spki: string): Promise<string> {
  const digest = await subtle().digest('SHA-256', fromB64url(spki));
  return b64url(new Uint8Array(digest));
}

export async function signRotationStatement(
  oldPrivateKey: CryptoKey,
  statement: CryptoRotationStatement,
  oldKeyType: 'rsa' | 'ec',
): Promise<string> {
  const data = utf8(canonicalJson(statement));
  const signature =
    oldKeyType === 'rsa'
      ? await subtle().sign({ name: 'RSASSA-PKCS1-v1_5' }, oldPrivateKey, data)
      : await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, oldPrivateKey, data);
  return b64url(new Uint8Array(signature));
}

export async function verifyRotationStatement(
  oldPublicKeySpki: string,
  proof: CryptoRotationProof,
  oldKeyType: 'rsa' | 'ec',
): Promise<boolean> {
  try {
    const data = utf8(canonicalJson(proof.statement));
    const signature = fromB64url(proof.signature);
    if (oldKeyType === 'rsa') {
      const key = await subtle().importKey(
        'spki',
        fromB64url(oldPublicKeySpki),
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
      );
      return subtle().verify({ name: 'RSASSA-PKCS1-v1_5' }, key, signature, data);
    }
    const key = await subtle().importKey(
      'spki',
      fromB64url(oldPublicKeySpki),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    return subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, data);
  } catch {
    return false;
  }
}

export function rotationStatementMatches(
  statement: CryptoRotationStatement,
  expected: { oldKeyId: string; newKeyId: string; newPublicKey: string },
): boolean {
  return (
    statement.oldKeyId === expected.oldKeyId &&
    statement.newKeyId === expected.newKeyId &&
    statement.newPublicKey === expected.newPublicKey
  );
}
