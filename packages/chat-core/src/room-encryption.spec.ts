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

  it('sendRoomMessage encrypts when roomCrypto has a room key', async () => {
    const sent: Array<{ command: string; payload: any }> = [];
    const client = {
      async send(command: string, payload?: any) {
        sent.push({ command, payload });
        return { ok: true, data: {} };
      },
    };
    const roomCrypto = {
      getRoomKey: async () => 'room-key',
      encryptPayload: async (_key: string, text: string) => `enc(${text})`,
    };
    const chat = createNexusChat({ client: client as never, roomCrypto: roomCrypto as never });
    await chat.sendRoomMessage('room-1', 'hello');
    const send = sent.find((c) => c.command === 'anx.communicate.rooms.message.send');
    expect(send?.payload.text).toBe('enc(hello)');
  });

  it('sendRoomMessage sends plaintext when the room has no key', async () => {
    const sent: Array<{ command: string; payload: any }> = [];
    const client = {
      async send(command: string, payload?: any) {
        sent.push({ command, payload });
        return { ok: true, data: {} };
      },
    };
    const roomCrypto = { getRoomKey: async () => null, encryptPayload: async () => 'x' };
    const chat = createNexusChat({ client: client as never, roomCrypto: roomCrypto as never });
    await chat.sendRoomMessage('room-1', 'hello');
    const send = sent.find((c) => c.command === 'anx.communicate.rooms.message.send');
    expect(send?.payload.text).toBe('hello');
  });
});
