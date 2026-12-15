/**
 * SDK key directory: resolves a recipient public key via `anx.crypto.keys.*`,
 * caches it, and tracks key changes against an optional trust store.
 *
 * A host that does not supply its own `CryptoKeyResolver` gets this directory
 * automatically when it enables `NexusClient({ crypto })`.
 */
import type {
  CommandCryptoAlg,
  CryptoContactKey,
  CryptoKeyResolver,
  CryptoRotationProof,
  CryptoTrustStore,
  TrustState,
} from './types.js';
import { CryptoError } from './types.js';
import { evaluateTrustState, fingerprintPublicKey, verifyRotationStatement } from './trust.js';

export interface CryptoKeyDirectoryOptions {
  /** Send an `anx.*` command (the client's own send). */
  send: (command: string, payload?: Record<string, unknown>) => Promise<unknown>;
  /** Default recipient key id (e.g. the region's `publicKeyId`). */
  recipientKeyId?: string;
  /** Cache TTL. Default 5 minutes. */
  ttlMs?: number;
  /** Optional per-contact trust store for key-change detection. */
  trustStore?: CryptoTrustStore;
  now?: () => number;
}

export interface CryptoKeyDirectory extends CryptoKeyResolver {
  resolve(keyId: string): Promise<CryptoContactKey | null>;
  resolveForCommand(command: string): Promise<CryptoContactKey | null>;
  /** Drop a cached key (e.g. after `CRYPTO_KEY_UNKNOWN`). */
  invalidate(keyId: string): void;
  /** Evaluate a key change against the trust store. */
  evaluateChange(input: {
    ownerKey: string;
    keyId: string;
    publicKey: string;
    rotationProof?: CryptoRotationProof;
    oldPublicKey?: string;
    oldKeyType?: 'rsa' | 'ec';
    revoked?: boolean;
  }): Promise<TrustState>;
}

function unwrapData(result: unknown): any {
  if (result && typeof result === 'object' && 'ok' in result) {
    const r = result as { ok: boolean; data?: unknown; message?: string };
    if (!r.ok) throw new CryptoError('CRYPTO_KEY_UNKNOWN', r.message || 'key lookup failed');
    return r.data;
  }
  return result;
}

export function createCryptoKeyDirectory(
  opts: CryptoKeyDirectoryOptions,
): CryptoKeyDirectory {
  const ttlMs = opts.ttlMs ?? 5 * 60 * 1000;
  const now = opts.now ?? (() => Date.now());
  const cache = new Map<string, { key: CryptoContactKey; expiresAt: number }>();

  async function resolve(keyId: string): Promise<CryptoContactKey | null> {
    const cached = cache.get(keyId);
    if (cached && cached.expiresAt > now()) return cached.key;
    let data: any;
    try {
      data = unwrapData(await opts.send('anx.crypto.keys.get', { keyId }));
    } catch {
      return null;
    }
    if (!data?.publicKey) return null;
    const key: CryptoContactKey = {
      keyId: String(data.keyId || keyId),
      alg: data.alg as CommandCryptoAlg,
      publicKey: String(data.publicKey),
      revoked: Boolean(data.revoked),
    };
    cache.set(keyId, { key, expiresAt: now() + ttlMs });
    return key;
  }

  async function resolveForCommand(_command: string): Promise<CryptoContactKey | null> {
    if (!opts.recipientKeyId) return null;
    return resolve(opts.recipientKeyId);
  }

  function invalidate(keyId: string): void {
    cache.delete(keyId);
  }

  async function evaluateChange(input: {
    ownerKey: string;
    keyId: string;
    publicKey: string;
    rotationProof?: CryptoRotationProof;
    oldPublicKey?: string;
    oldKeyType?: 'rsa' | 'ec';
    revoked?: boolean;
  }): Promise<TrustState> {
    const previous = opts.trustStore ? await opts.trustStore.get(input.ownerKey) : null;
    let rotationProofValid = false;
    if (previous && input.rotationProof && input.oldPublicKey && input.oldKeyType) {
      rotationProofValid = await verifyRotationStatement(
        input.oldPublicKey,
        input.rotationProof,
        input.oldKeyType,
      );
    }
    const newFingerprint = await fingerprintPublicKey(input.publicKey);
    const trustState = evaluateTrustState({
      previousKeyId: previous?.keyId,
      previousFingerprint: previous?.fingerprint,
      newKeyId: input.keyId,
      newFingerprint,
      revoked: input.revoked,
      rotationProofValid,
    });
    if (opts.trustStore) {
      await opts.trustStore.set(input.ownerKey, {
        keyId: input.keyId,
        fingerprint: newFingerprint,
        trustState,
      });
    }
    return trustState;
  }

  return { resolve, resolveForCommand, invalidate, evaluateChange };
}
