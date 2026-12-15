import { describe, expect, it } from 'vitest';
import {
  createRoomCrypto,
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
        return { wrappedKeys: [{ deviceId: device.deviceId, wrappedKey: wrapped }] };
      }
      return {};
    });
    const crypto = createRoomCrypto({ client, store });
    expect(await crypto.getRoomKey('room-1')).toBe(ROOM_KEY);
  });

  it('returns null when the room has no wrapped key for this device', async () => {
    const client = fakeClient((command) => {
      if (command === 'anx.communicate.rooms.get') return { wrappedKeys: [] };
      return {};
    });
    const crypto = createRoomCrypto({ client, store: memoryStore() });
    expect(await crypto.getRoomKey('room-1')).toBeNull();
  });
});
