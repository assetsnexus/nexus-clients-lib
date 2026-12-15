/**
 * Client-side E2E (`client_v1`) room crypto.
 *
 * The client generates a P-256 device keypair, publishes the public key, and
 * wraps the per-room key for each member device via ECDH. The server stores the
 * public keys and the wrapped keys; it never sees the room key.
 *
 * Wire (wrapped key): `base64url(ephemeralSpki || iv || tag || ct)`.
 * Message payload: `{ encrypted: true, keyScope: 'client', ciphertext, iv, authTag }`.
 */

export type StoredDeviceKey = {
  deviceId: string;
  algorithm: 'p256';
  /** base64url SPKI. */
  publicKey: string;
  /** Private key JWK (never leaves the client). */
  privateKeyJwk: JsonWebKey;
};

export type RoomCryptoStore = {
  loadDeviceKey(): Promise<StoredDeviceKey | null>;
  saveDeviceKey(key: StoredDeviceKey): Promise<void>;
  loadRoomKey(roomId: string): Promise<string | null>;
  saveRoomKey(roomId: string, key: string | null): Promise<void>;
};

export type RoomCryptoClient = {
  send(command: string, payload?: Record<string, unknown>): Promise<unknown>;
};

export type RoomCrypto = {
  ensureDeviceKey(): Promise<StoredDeviceKey>;
  getRoomKey(roomId: string): Promise<string | null>;
  upgradeRoom(roomId: string): Promise<void>;
  downgradeRoom(roomId: string): Promise<void>;
  encryptPayload(roomKey: string, plaintext: string): Promise<string>;
  decryptPayload(roomKey: string, payload: string): Promise<string>;
};

const IV_LEN = 12;
const TAG_LEN = 16;
const P256_SPKI_LEN = 91;
const HKDF_INFO = 'anx-room-key-v1';

function subtle(): SubtleCrypto {
  const s = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  if (!s) throw new Error('WebCrypto is not available');
  return s;
}

function randomBytes(len: number): Uint8Array<ArrayBuffer> {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c?.getRandomValues) throw new Error('getRandomValues is not available');
  return c.getRandomValues(new Uint8Array(len));
}

function b64url(bytes: Uint8Array): string {
  let base64: string;
  if (typeof btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    base64 = btoa(binary);
  } else {
    base64 = Buffer.from(bytes).toString('base64');
  }
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

function utf8(value: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new TextEncoder().encode(value));
}

function fromUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function deriveAesKey(shared: ArrayBuffer): Promise<CryptoKey> {
  const hkdf = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(HKDF_INFO) },
    hkdf,
    256,
  );
  return subtle().importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function importRoomKey(roomKeyBase64: string): Promise<CryptoKey> {
  return subtle().importKey('raw', fromB64url(roomKeyBase64), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
}

/** Wrap a room key for one recipient device (P-256 ECDH + AES-GCM). */
export async function wrapRoomKeyForDevice(
  roomKeyBase64: string,
  recipientPublicKeySpki: string,
): Promise<string> {
  const recipient = await subtle().importKey(
    'spki',
    fromB64url(recipientPublicKeySpki),
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    [],
  );
  const ephemeral = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const shared = await subtle().deriveBits(
    { name: 'ECDH', public: recipient },
    ephemeral.privateKey,
    256,
  );
  const key = await deriveAesKey(shared);
  const iv = randomBytes(IV_LEN);
  const encrypted = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv }, key, utf8(roomKeyBase64)),
  );
  const ct = encrypted.slice(0, encrypted.length - TAG_LEN);
  const tag = encrypted.slice(encrypted.length - TAG_LEN);
  const encSpki = new Uint8Array(await subtle().exportKey('spki', ephemeral.publicKey));
  return b64url(concat([encSpki, iv, tag, ct]));
}

/** Unwrap a room key with this device's private key. */
export async function unwrapRoomKeyForDevice(
  wrapped: string,
  device: StoredDeviceKey,
): Promise<string> {
  const buf = fromB64url(wrapped);
  if (buf.length < P256_SPKI_LEN + IV_LEN + TAG_LEN) {
    throw new Error('wrapped room key is truncated');
  }
  const encSpki = buf.slice(0, P256_SPKI_LEN);
  const iv = buf.slice(P256_SPKI_LEN, P256_SPKI_LEN + IV_LEN);
  const tag = buf.slice(P256_SPKI_LEN + IV_LEN, P256_SPKI_LEN + IV_LEN + TAG_LEN);
  const ct = buf.slice(P256_SPKI_LEN + IV_LEN + TAG_LEN);
  const privateKey = await subtle().importKey(
    'jwk',
    device.privateKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
  const ephemeral = await subtle().importKey(
    'spki',
    encSpki,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    [],
  );
  const shared = await subtle().deriveBits(
    { name: 'ECDH', public: ephemeral },
    privateKey,
    256,
  );
  const key = await deriveAesKey(shared);
  const plain = await subtle().decrypt(
    { name: 'AES-GCM', iv },
    key,
    concat([ct, tag]),
  );
  return fromUtf8(new Uint8Array(plain));
}

/** Encrypt a room message body with the room key (client-scoped payload). */
export async function encryptRoomPayload(
  roomKeyBase64: string,
  plaintext: string,
): Promise<string> {
  const key = await importRoomKey(roomKeyBase64);
  const iv = randomBytes(IV_LEN);
  const encrypted = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv }, key, utf8(plaintext)),
  );
  const ct = encrypted.slice(0, encrypted.length - TAG_LEN);
  const tag = encrypted.slice(encrypted.length - TAG_LEN);
  return JSON.stringify({
    encrypted: true,
    keyScope: 'client',
    ciphertext: b64url(ct),
    iv: b64url(iv),
    authTag: b64url(tag),
  });
}

/** Decrypt a client-scoped room message body; a plaintext body is returned as-is. */
export async function decryptRoomPayload(
  roomKeyBase64: string,
  payload: string,
): Promise<string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return payload;
  }
  const row = parsed as {
    encrypted?: boolean;
    keyScope?: string;
    ciphertext?: string;
    iv?: string;
    authTag?: string;
  };
  if (!row || row.encrypted !== true || row.keyScope !== 'client') return payload;
  if (!row.ciphertext || !row.iv || !row.authTag) return payload;
  const key = await importRoomKey(roomKeyBase64);
  const plain = await subtle().decrypt(
    { name: 'AES-GCM', iv: fromB64url(row.iv) },
    key,
    concat([fromB64url(row.ciphertext), fromB64url(row.authTag)]),
  );
  return fromUtf8(new Uint8Array(plain));
}

function unwrapData(result: unknown): any {
  if (result && typeof result === 'object' && 'ok' in result) {
    const r = result as { ok: boolean; data?: unknown; message?: string };
    if (!r.ok) throw new Error(r.message || 'command failed');
    return r.data;
  }
  return result;
}

function newDeviceId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return b64url(randomBytes(16));
}

/**
 * localStorage-backed store for the room crypto. Suitable for browsers and
 * Electron renderers; a host with a stronger store (OS keychain, IndexedDB)
 * can implement `RoomCryptoStore` itself.
 */
export function createWebRoomCryptoStore(prefix = 'anx.roomCrypto'): RoomCryptoStore {
  const deviceKey = `${prefix}.deviceKey`;
  const roomPrefix = `${prefix}.roomKey.`;
  const storage = (globalThis as { localStorage?: Storage }).localStorage;
  const read = (key: string): unknown => {
    try {
      const raw = storage?.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const write = (key: string, value: unknown): void => {
    try {
      if (value == null) storage?.removeItem(key);
      else storage?.setItem(key, JSON.stringify(value));
    } catch {
      // Quota / privacy mode: the in-memory cache still works for this session.
    }
  };
  return {
    async loadDeviceKey() {
      return read(deviceKey) as StoredDeviceKey | null;
    },
    async saveDeviceKey(key) {
      write(deviceKey, key);
    },
    async loadRoomKey(roomId) {
      const row = read(roomPrefix + roomId) as { key?: string } | null;
      return row && typeof row.key === 'string' ? row.key : null;
    },
    async saveRoomKey(roomId, key) {
      write(roomPrefix + roomId, key ? { key } : null);
    },
  };
}

export function createRoomCrypto(opts: {
  client: RoomCryptoClient;
  store: RoomCryptoStore;
  deviceId?: string;
}): RoomCrypto {
  const { client, store } = opts;

  async function ensureDeviceKey(): Promise<StoredDeviceKey> {
    const existing = await store.loadDeviceKey();
    if (existing) return existing;
    const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ]);
    const publicKey = b64url(new Uint8Array(await subtle().exportKey('spki', pair.publicKey)));
    const privateKeyJwk = await subtle().exportKey('jwk', pair.privateKey);
    const deviceId = opts.deviceId || newDeviceId();
    const stored: StoredDeviceKey = {
      deviceId,
      algorithm: 'p256',
      publicKey,
      privateKeyJwk,
    };
    await store.saveDeviceKey(stored);
    unwrapData(
      await client.send('anx.communicate.rooms.device-keys.upsert', {
        deviceId,
        algorithm: 'p256',
        publicKey,
      }),
    );
    return stored;
  }

  async function getRoomKey(roomId: string): Promise<string | null> {
    const cached = await store.loadRoomKey(roomId);
    if (cached) return cached;
    const room = unwrapData(await client.send('anx.communicate.rooms.get', { roomId }));
    // Only a client_v1 room has wrapped keys; do not publish a device key for a
    // plaintext room.
    if (room?.encryptionMode !== 'client_v1') return null;
    const device = await ensureDeviceKey();
    const wrapped = Array.isArray(room?.wrappedKeys) ? room.wrappedKeys : [];
    const entry = wrapped.find(
      (row: { deviceId?: string }) => row && row.deviceId === device.deviceId,
    );
    if (!entry?.wrappedKey) return null;
    const roomKey = await unwrapRoomKeyForDevice(entry.wrappedKey, device);
    await store.saveRoomKey(roomId, roomKey);
    // Best-effort: wrap the room key for any device that joined since the last
    // wrap (e.g. a member's second device). A failure must not block the read.
    try {
      await rewrapForNewDevices(roomId, roomKey, device);
    } catch {
      // ignore
    }
    return roomKey;
  }

  /**
   * Wrap the room key for any member device that has no `wrappedKeys` entry yet.
   * Called by an existing device (which holds the room key) so a newly added
   * device can decrypt the room.
   */
  async function rewrapForNewDevices(
    roomId: string,
    roomKey: string,
    device: StoredDeviceKey,
  ): Promise<void> {
    const room = unwrapData(await client.send('anx.communicate.rooms.get', { roomId }));
    if (room?.encryptionMode !== 'client_v1') return;
    const existing = new Set(
      (Array.isArray(room.wrappedKeys) ? room.wrappedKeys : []).map(
        (row: { deviceId?: string }) => row?.deviceId,
      ),
    );
    const members = (Array.isArray(room.participants) ? room.participants : [])
      .filter((p: { type?: string }) => p && p.type === 'user')
      .map((p: { id: string }) => p.id);
    for (const userId of members) {
      let devices: Array<{ deviceId?: string; publicKey?: string }> = [];
      try {
        devices = unwrapData(
          await client.send('anx.communicate.rooms.device-keys.peer', { targetUserId: userId }),
        );
      } catch {
        continue;
      }
      for (const d of devices || []) {
        if (!d?.deviceId || !d?.publicKey || existing.has(d.deviceId)) continue;
        unwrapData(
          await client.send('anx.communicate.rooms.wrapped-keys.upsert', {
            roomId,
            recipientUserId: userId,
            deviceId: d.deviceId,
            algorithm: 'p256',
            wrappedKey: await wrapRoomKeyForDevice(roomKey, d.publicKey),
            senderDeviceId: device.deviceId,
          }),
        );
      }
    }
  }

  async function upgradeRoom(roomId: string): Promise<void> {
    const device = await ensureDeviceKey();
    const roomKey = b64url(randomBytes(32));
    const room = unwrapData(await client.send('anx.communicate.rooms.get', { roomId }));
    const members = (Array.isArray(room?.participants) ? room.participants : [])
      .filter((p: { type?: string }) => p && p.type === 'user')
      .map((p: { id: string }) => p.id);
    const wrappedKeys: Array<Record<string, unknown>> = [];
    for (const userId of members) {
      let devices: Array<{ deviceId?: string; publicKey?: string }> = [];
      try {
        devices = unwrapData(
          await client.send('anx.communicate.rooms.device-keys.peer', { targetUserId: userId }),
        );
      } catch (err) {
        // Fail closed: a member we cannot wrap for would be locked out of the
        // room, so do not flip it to client_v1.
        throw new Error(
          `Cannot upgrade: device keys for member ${userId} are unavailable (${
            err instanceof Error ? err.message : String(err)
          })`,
        );
      }
      const usable = (devices || []).filter((d) => d?.deviceId && d?.publicKey);
      if (!usable.length) {
        throw new Error(`Cannot upgrade: member ${userId} has no published device key`);
      }
      for (const d of usable) {
        wrappedKeys.push({
          recipientUserId: userId,
          deviceId: d.deviceId,
          algorithm: 'p256',
          wrappedKey: await wrapRoomKeyForDevice(roomKey, d.publicKey!),
          senderDeviceId: device.deviceId,
        });
      }
    }
    unwrapData(
      await client.send('anx.communicate.rooms.encryption.upgrade', {
        roomId,
        targetMode: 'client_v1',
      }),
    );
    for (const row of wrappedKeys) {
      unwrapData(
        await client.send('anx.communicate.rooms.wrapped-keys.upsert', { roomId, ...row }),
      );
    }
    await store.saveRoomKey(roomId, roomKey);
  }

  async function downgradeRoom(roomId: string): Promise<void> {
    const roomKey = await getRoomKey(roomId);
    if (!roomKey) throw new Error('Room key unavailable; cannot downgrade');
    unwrapData(
      await client.send('anx.communicate.rooms.encryption.downgrade', {
        roomId,
        targetMode: 'server_group_v1',
        plainRoomKey: roomKey,
      }),
    );
    await store.saveRoomKey(roomId, null);
  }

  return {
    ensureDeviceKey,
    getRoomKey,
    upgradeRoom,
    downgradeRoom,
    encryptPayload: encryptRoomPayload,
    decryptPayload: decryptRoomPayload,
  };
}
