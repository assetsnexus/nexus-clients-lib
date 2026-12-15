import { describe, expect, it } from 'vitest';
import { createNexusChat } from './index.js';

function fakeClient() {
  return {
    async send() {
      return { ok: true, data: {} };
    },
  };
}

describe('room encryption with roomCrypto', () => {
  it('upgradeRoomEncryption delegates to roomCrypto.upgradeRoom', async () => {
    const calls: string[] = [];
    const roomCrypto = {
      upgradeRoom: async (roomId: string) => {
        calls.push(roomId);
      },
      downgradeRoom: async () => {},
    };
    const chat = createNexusChat({
      client: fakeClient() as never,
      roomCrypto: roomCrypto as never,
    });
    const res = await chat.upgradeRoomEncryption({ roomId: 'room-1', targetMode: 'client_v1' });
    expect(calls).toEqual(['room-1']);
    expect(res.encryptionMode).toBe('client_v1');
  });

  it('downgradeRoomEncryption delegates to roomCrypto.downgradeRoom', async () => {
    const calls: string[] = [];
    const roomCrypto = {
      upgradeRoom: async () => {},
      downgradeRoom: async (roomId: string) => {
        calls.push(roomId);
      },
    };
    const chat = createNexusChat({
      client: fakeClient() as never,
      roomCrypto: roomCrypto as never,
    });
    const res = await chat.downgradeRoomEncryption({
      roomId: 'room-1',
      targetMode: 'server_group_v1',
    });
    expect(calls).toEqual(['room-1']);
    expect(res.encryptionMode).toBe('server_group_v1');
  });
});
