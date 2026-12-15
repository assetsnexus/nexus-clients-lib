import { describe, expect, it } from 'vitest';
import {
  createRoomCrypto,
  createWebRoomCryptoStore,
  decryptRoomPayload,
  encryptRoomPayload,
  unwrapRoomKeyForDevice,
  wrapRoomKeyForDevice,
  type RoomCryptoStore,
  type StoredDeviceKey,
} from './room-crypto.js';

function memoryStore(): RoomCryptoStore {
  let device: StoredDeviceKey | null = null;
  const roomKeys = new Map<string, string>();
  return {
    async loadDeviceKey() {
      return device;
    },
    async saveDeviceKey(key) {
      device = key;
    },
    async loadRoomKey(roomId) {
      return roomKeys.get(roomId) ?? null;
    },
    async saveRoomKey(roomId, key) {
      if (key) roomKeys.set(roomId, key);
      else roomKeys.delete(roomId);
    },
  };
}

function fakeClient(handler: (command: string, payload: any) => any) {
  return {
    async send(command: string, payload?: Record<string, unknown>) {
      return { ok: true, data: handler(command, payload) };
    },
  };
}

const ROOM_KEY = Buffer.alloc(32).toString('base64url');

describe('room-crypto (client_v1)', () => {
  it('wraps and unwraps a room key for a device', async () => {
    const crypto = createRoomCrypto({ client: fakeClient(() => ({})), store: memoryStore() });
    const device = await crypto.ensureDeviceKey();
    const wrapped = await wrapRoomKeyForDevice(ROOM_KEY, device.publicKey);
    expect(wrapped).not.toContain(ROOM_KEY);
    expect(await unwrapRoomKeyForDevice(wrapped, device)).toBe(ROOM_KEY);
  });

  it('encrypts and decrypts a room payload', async () => {
    const encrypted = await encryptRoomPayload(ROOM_KEY, 'hello');
    expect(encrypted).not.toContain('hello');
    const parsed = JSON.parse(encrypted);
    expect(parsed).toMatchObject({ encrypted: true, keyScope: 'client' });
    expect(await decryptRoomPayload(ROOM_KEY, encrypted)).toBe('hello');
  });

  it('returns a plaintext payload unchanged', async () => {
    expect(await decryptRoomPayload(ROOM_KEY, 'plain text')).toBe('plain text');
  });

  it('publishes the device key once', async () => {
    const calls: string[] = [];
    const client = fakeClient((command) => {
      calls.push(command);
      return {};
    });
    const crypto = createRoomCrypto({ client, store: memoryStore() });
    const first = await crypto.ensureDeviceKey();
    const second = await crypto.ensureDeviceKey();
    expect(second.deviceId).toBe(first.deviceId);
    expect(calls.filter((c) => c === 'anx.communicate.rooms.device-keys.upsert')).toHaveLength(1);
  });

  it('unwraps the room key from the room detail', async () => {
    const store = memoryStore();
    const bootstrap = createRoomCrypto({ client: fakeClient(() => ({})), store });
    const device = await bootstrap.ensureDeviceKey();
    const wrapped = await wrapRoomKeyForDevice(ROOM_KEY, device.publicKey);
    const client = fakeClient((command) => {
      if (command === 'anx.communicate.rooms.get') {
        return {
          encryptionMode: 'client_v1',
          wrappedKeys: [{ deviceId: device.deviceId, wrappedKey: wrapped }],
        };
      }
      return {};
    });
    const crypto = createRoomCrypto({ client, store });
    expect(await crypto.getRoomKey('room-1')).toBe(ROOM_KEY);
  });

  it('returns null when the room has no wrapped key for this device', async () => {
    const client = fakeClient((command) => {
      if (command === 'anx.communicate.rooms.get') {
        return { encryptionMode: 'client_v1', wrappedKeys: [] };
      }
      return {};
    });
    const crypto = createRoomCrypto({ client, store: memoryStore() });
    expect(await crypto.getRoomKey('room-1')).toBeNull();
  });

  it('returns null for a non-client_v1 room without publishing a device key', async () => {
    const calls: string[] = [];
    const client = fakeClient((command) => {
      calls.push(command);
      if (command === 'anx.communicate.rooms.get') return { encryptionMode: 'server_group_v1' };
      return {};
    });
    const crypto = createRoomCrypto({ client, store: memoryStore() });
    expect(await crypto.getRoomKey('room-1')).toBeNull();
    expect(calls).not.toContain('anx.communicate.rooms.device-keys.upsert');
  });

  it('upgradeRoom wraps the room key for member devices', async () => {
    const peer = createRoomCrypto({ client: fakeClient(() => ({})), store: memoryStore() });
    const peerDevice = await peer.ensureDeviceKey();
    const calls: Array<{ command: string; payload: any }> = [];
    const client = fakeClient((command, payload) => {
      calls.push({ command, payload });
      if (command === 'anx.communicate.rooms.get') {
        return { encryptionMode: 'client_v1', participants: [{ type: 'user', id: 'u1' }] };
      }
      if (command === 'anx.communicate.rooms.device-keys.peer') {
        return [{ deviceId: peerDevice.deviceId, publicKey: peerDevice.publicKey }];
      }
      return {};
    });
    const crypto = createRoomCrypto({ client, store: memoryStore() });
    await crypto.upgradeRoom('room-1');
    const upserts = calls.filter(
      (c) => c.command === 'anx.communicate.rooms.wrapped-keys.upsert',
    );
    expect(upserts).toHaveLength(1);
    expect(upserts[0].payload.recipientUserId).toBe('u1');
    expect(upserts[0].payload.deviceId).toBe(peerDevice.deviceId);
    expect(calls.some((c) => c.command === 'anx.communicate.rooms.encryption.upgrade')).toBe(true);
  });

  it('downgradeRoom sends the plaintext room key', async () => {
    const store = memoryStore();
    const bootstrap = createRoomCrypto({ client: fakeClient(() => ({})), store });
    const device = await bootstrap.ensureDeviceKey();
    const wrapped = await wrapRoomKeyForDevice(ROOM_KEY, device.publicKey);
    const calls: Array<{ command: string; payload: any }> = [];
    const client = fakeClient((command, payload) => {
      calls.push({ command, payload });
      if (command === 'anx.communicate.rooms.get') {
        return {
          encryptionMode: 'client_v1',
          wrappedKeys: [{ deviceId: device.deviceId, wrappedKey: wrapped }],
        };
      }
      return {};
    });
    const crypto = createRoomCrypto({ client, store });
    await crypto.downgradeRoom('room-1');
    const downgrade = calls.find(
      (c) => c.command === 'anx.communicate.rooms.encryption.downgrade',
    );
    expect(downgrade?.payload.plainRoomKey).toBe(ROOM_KEY);
  });

  it('rejects a tampered wrapped key', async () => {
    const crypto = createRoomCrypto({ client: fakeClient(() => ({})), store: memoryStore() });
    const device = await crypto.ensureDeviceKey();
    const wrapped = await wrapRoomKeyForDevice(ROOM_KEY, device.publicKey);
    const bytes = Buffer.from(wrapped, 'base64url');
    bytes[bytes.length - 1] ^= 0xff;
    await expect(unwrapRoomKeyForDevice(bytes.toString('base64url'), device)).rejects.toThrow();
  });

  it('rejects decrypting with the wrong room key', async () => {
    const encrypted = await encryptRoomPayload(ROOM_KEY, 'hello');
    const wrong = Buffer.alloc(32, 1).toString('base64url');
    await expect(decryptRoomPayload(wrong, encrypted)).rejects.toThrow();
  });

  it('createWebRoomCryptoStore round-trips through localStorage', async () => {
    const backing = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => {
        backing.set(key, value);
      },
      removeItem: (key: string) => {
        backing.delete(key);
      },
    };
    try {
      const web = createWebRoomCryptoStore('test.roomCrypto');
      const device = {
        deviceId: 'd1',
        algorithm: 'p256' as const,
        publicKey: 'pk',
        privateKeyJwk: { kty: 'EC' },
      };
      await web.saveDeviceKey(device);
      expect(await web.loadDeviceKey()).toEqual(device);
      await web.saveRoomKey('r1', 'key');
      expect(await web.loadRoomKey('r1')).toBe('key');
      await web.saveRoomKey('r1', null);
      expect(await web.loadRoomKey('r1')).toBeNull();
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('upgradeRoom fails closed when a member has no device key', async () => {
    const client = fakeClient((command) => {
      if (command === 'anx.communicate.rooms.get') {
        return { encryptionMode: 'client_v1', participants: [{ type: 'user', id: 'u1' }] };
      }
      if (command === 'anx.communicate.rooms.device-keys.peer') return [];
      return {};
    });
    const crypto = createRoomCrypto({ client, store: memoryStore() });
    await expect(crypto.upgradeRoom('room-1')).rejects.toThrow(/no published device key/);
  });

  it('upgradeRoom fails closed when a member device-key lookup fails', async () => {
    const client = {
      async send(command: string) {
        if (command === 'anx.communicate.rooms.get') {
          return {
            ok: true,
            data: { encryptionMode: 'client_v1', participants: [{ type: 'user', id: 'u1' }] },
          };
        }
        if (command === 'anx.communicate.rooms.device-keys.peer') {
          return { ok: false, message: 'forbidden' };
        }
        return { ok: true, data: {} };
      },
    };
    const crypto = createRoomCrypto({ client: client as never, store: memoryStore() });
    await expect(crypto.upgradeRoom('room-1')).rejects.toThrow(/unavailable/);
  });

  it('getRoomKey re-wraps the room key for a new device', async () => {
    const store = memoryStore();
    const bootstrap = createRoomCrypto({ client: fakeClient(() => ({})), store });
    const device = await bootstrap.ensureDeviceKey();
    const wrapped = await wrapRoomKeyForDevice(ROOM_KEY, device.publicKey);
    const newDevice = await createRoomCrypto({
      client: fakeClient(() => ({})),
      store: memoryStore(),
    }).ensureDeviceKey();
    const calls: Array<{ command: string; payload: any }> = [];
    const client = fakeClient((command, payload) => {
      calls.push({ command, payload });
      if (command === 'anx.communicate.rooms.get') {
        return {
          encryptionMode: 'client_v1',
          participants: [{ type: 'user', id: 'u1' }],
          wrappedKeys: [{ deviceId: device.deviceId, wrappedKey: wrapped }],
        };
      }
      if (command === 'anx.communicate.rooms.device-keys.peer') {
        return [{ deviceId: newDevice.deviceId, publicKey: newDevice.publicKey }];
      }
      return {};
    });
    const crypto = createRoomCrypto({ client, store });
    expect(await crypto.getRoomKey('room-1')).toBe(ROOM_KEY);
    const upserts = calls.filter(
      (c) => c.command === 'anx.communicate.rooms.wrapped-keys.upsert',
    );
    expect(upserts).toHaveLength(1);
    expect(upserts[0].payload.deviceId).toBe(newDevice.deviceId);
  });
});
