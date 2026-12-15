/**
 * Command-payload crypto types (SDK side).
 *
 * The wire is the same as the region/sidecar: an optional `crypto` block on the
 * command envelope. Absent = plaintext. The SDK uses WebCrypto P-256 ECDH +
 * HKDF-SHA256 + AES-256-GCM, which works in browsers, React Native (WebCrypto
 * polyfill) and Node 19+.
 */

export type CommandCryptoAlg =
  | 'x25519-hkdf-sha256-aes256gcm'
  | 'p256-hkdf-sha256-aes256gcm'
  | 'ml-kem-768-hkdf-sha256-aes256gcm'
  | 'rsa-oaep-sha256-aes256gcm';

export type CommandCryptoMode = 'sealed' | 'session';

export type TrustState = 'tofu' | 'verified' | 'rotated' | 'changed' | 'revoked';

export interface CommandCryptoBlock {
  v: 1;
  mode: CommandCryptoMode;
  keyId: string;
  sealed?: string;
  sessionId?: string;
  seq?: number;
  ct?: string;
  aad?: string;
}

export interface CryptoContactKey {
  keyId: string;
  alg: CommandCryptoAlg;
  /** base64url SPKI DER. */
  publicKey: string;
  revoked?: boolean;
}

/** Resolves the recipient public key for a command (e.g. the region's key). */
export interface CryptoKeyResolver {
  resolve(keyId: string): Promise<CryptoContactKey | null>;
  resolveForCommand(command: string): Promise<CryptoContactKey | null>;
}

/** The client's own keypair (the response is sealed to it). */
export interface CryptoIdentity {
  keyId: string;
  alg: CommandCryptoAlg;
  /** base64url SPKI (published via `anx.crypto.keys.publish`). */
  publicKey: string;
  /**
   * The matching private key. Never leaves the client.
   *
   * ECDH algorithms use a WebCrypto `CryptoKey`; ML-KEM-768 uses the raw
   * FIPS 203 secret key bytes (2400 bytes), because WebCrypto has no ML-KEM
   * primitive. See `generateMlKemIdentity()`.
   */
  privateKey: CryptoKey | Uint8Array;
}

export interface CryptoTrustRecord {
  keyId: string;
  fingerprint: string;
  trustState: TrustState;
}

/** Optional per-contact trust store for key-change detection. */
export interface CryptoTrustStore {
  get(ownerKey: string): Promise<CryptoTrustRecord | null>;
  set(ownerKey: string, value: CryptoTrustRecord): Promise<void>;
}

export interface CryptoClientOptions {
  identity: CryptoIdentity;
  /**
   * Resolve the recipient key. When omitted, the client builds a key directory
   * from `anx.crypto.keys.get` using `recipientKeyId` (or the region's
   * `publicKeyId`).
   */
  resolver?: CryptoKeyResolver;
  /** Default recipient key id (e.g. the region's `publicKeyId`). */
  recipientKeyId?: string;
  /** Optional trust store for key-change detection. */
  trustStore?: CryptoTrustStore;
  /** Seal every command by default. A per-call `crypto` option overrides. */
  enabled?: boolean;
}

export interface CryptoRotationStatement {
  v: 1;
  oldKeyId: string;
  newKeyId: string;
  newAlg: CommandCryptoAlg;
  newPublicKey: string;
  notBefore: string;
  notAfter: string;
}

export interface CryptoRotationProof {
  statement: CryptoRotationStatement;
  signature: string;
}

export interface CryptoTrustRecord {
  keyId: string;
  fingerprint: string;
  trustState: TrustState;
  verifiedAt?: string;
}

export class CryptoError extends Error {
  constructor(
    readonly code:
      | 'CRYPTO_UNSUPPORTED'
      | 'CRYPTO_INVALID'
      | 'CRYPTO_KEY_UNKNOWN'
      | 'CRYPTO_KEY_CHANGED'
      | 'CRYPTO_KEY_REVOKED',
    message: string,
  ) {
    super(message);
    this.name = 'CryptoError';
  }
}
