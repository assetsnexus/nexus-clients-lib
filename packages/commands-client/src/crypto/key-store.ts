/**
 * Client key store for command-payload crypto.
 *
 * Prefers IndexedDB, which can persist a **non-extractable** `CryptoKey`: an XSS
 * payload can use the key but cannot export it. Falls back to `localStorage`
 * (storing the PKCS8 bytes) where IndexedDB is unavailable — e.g. a headless
 * test or an older WebView.
 */
import { fromB64url, b64url } from './encoding.js';

export interface StoredCryptoIdentity {
  keyId: string;
  /** base64url SPKI. */
  publicKey: string;
  /** Non-extractable private key (IndexedDB) or an imported key (localStorage). */
  privateKey: CryptoKey;
}

export interface CryptoKeyStore {
  load(userId: string): Promise<StoredCryptoIdentity | null>;
  save(userId: string, identity: StoredCryptoIdentity, pkcs8: string): Promise<void>;
}

const DB_NAME = 'anx_cmd_crypto';
const STORE = 'keys';
const LS_PREFIX = 'anx_cmd_crypto_key';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key: string): Promise<unknown> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function importPkcs8(pkcs8: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'pkcs8',
    fromB64url(pkcs8),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
}

export function createWebCryptoKeyStore(): CryptoKeyStore {
  return {
    async load(userId) {
      if (hasIndexedDb()) {
        try {
          const row = (await idbGet(userId)) as StoredCryptoIdentity | null;
          if (row?.privateKey) return row;
        } catch {
          /* fall through to localStorage */
        }
      }
      try {
        const raw = localStorage.getItem(`${LS_PREFIX}:${userId}`);
        if (!raw) return null;
        const stored = JSON.parse(raw) as { keyId: string; publicKey: string; privateKey: string };
        if (!stored?.privateKey) return null;
        return {
          keyId: stored.keyId,
          publicKey: stored.publicKey,
          privateKey: await importPkcs8(stored.privateKey),
        };
      } catch {
        return null;
      }
    },
    async save(userId, identity, pkcs8) {
      if (hasIndexedDb()) {
        try {
          await idbPut(userId, {
            keyId: identity.keyId,
            publicKey: identity.publicKey,
            privateKey: identity.privateKey,
          });
          return;
        } catch {
          /* fall through to localStorage */
        }
      }
      try {
        localStorage.setItem(
          `${LS_PREFIX}:${userId}`,
          JSON.stringify({
            keyId: identity.keyId,
            publicKey: identity.publicKey,
            privateKey: pkcs8,
          }),
        );
      } catch {
        /* storage unavailable */
      }
    },
  };
}

/** Export a P-256 private key as base64url PKCS8 (for the localStorage fallback). */
export async function exportP256PrivateKey(privateKey: CryptoKey): Promise<string> {
  const der = await crypto.subtle.exportKey('pkcs8', privateKey);
  return b64url(new Uint8Array(der));
}

/**
 * Generate a P-256 identity whose private key is **non-extractable** (so it can
 * be persisted in IndexedDB without being exportable). Returns the public SPKI
 * and the PKCS8 bytes for the localStorage fallback.
 */
export async function generateP256Identity(): Promise<{
  publicKey: string;
  privateKey: CryptoKey;
  pkcs8: string;
}> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey)));
  const pkcs8 = b64url(new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey)));
  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    fromB64url(pkcs8),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
  return { publicKey, privateKey, pkcs8 };
}
