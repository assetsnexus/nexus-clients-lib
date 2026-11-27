import { describe, expect, it, vi } from 'vitest';
import {
  getSlashCommand,
  listSlashCommands,
  parseSlashCommand,
  registerSlashCommand,
  runSlashCommand,
  type SlashCommandChat,
} from './slash-commands.js';

function fakeChat(
  impl?: (opts: { conversationId: string }) => Promise<{ conversationId: string; compacted: boolean }>,
): SlashCommandChat {
  return {
    compactConversation: vi.fn(
      impl ?? (async (opts) => ({ conversationId: opts.conversationId, compacted: true })),
    ),
  };
}

describe('parseSlashCommand', () => {
  it('parses a bare command', () => {
    expect(parseSlashCommand('/compact')).toEqual({ name: 'compact', args: [] });
  });

  it('lowercases the name and splits arguments', () => {
    expect(parseSlashCommand('  /Compact  a b ')).toEqual({ name: 'compact', args: ['a', 'b'] });
  });

  it('rejects a space after the slash', () => {
    expect(parseSlashCommand('/ compact')).toBeNull();
  });

  it('rejects ordinary messages and mid-sentence slashes', () => {
    expect(parseSlashCommand('hello /compact')).toBeNull();
    expect(parseSlashCommand('see https://example.com')).toBeNull();
    expect(parseSlashCommand('/')).toBeNull();
    expect(parseSlashCommand('')).toBeNull();
  });
});

describe('runSlashCommand', () => {
  it('falls through for a normal message', async () => {
    const chat = fakeChat();
    await expect(runSlashCommand('hello', { chat, conversationId: 'c1' })).resolves.toEqual({
      handled: false,
    });
    expect(chat.compactConversation).not.toHaveBeenCalled();
  });

  it('compacts the active conversation', async () => {
    const chat = fakeChat();
    const outcome = await runSlashCommand('/compact', { chat, conversationId: 'c1' });
    expect(chat.compactConversation).toHaveBeenCalledWith({ conversationId: 'c1' });
    expect(outcome).toMatchObject({ handled: true, ok: true });
  });

  it('reports when nothing was folded', async () => {
    const chat = fakeChat(async (opts) => ({ conversationId: opts.conversationId, compacted: false }));
    const outcome = await runSlashCommand('/compact', { chat, conversationId: 'c1' });
    expect(outcome).toMatchObject({ handled: true, ok: true, message: 'Nothing further to fold.' });
  });

  it('refuses without a conversation', async () => {
    const chat = fakeChat();
    const outcome = await runSlashCommand('/compact', { chat, conversationId: null });
    expect(chat.compactConversation).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ handled: true, ok: false, code: 'NO_CONVERSATION' });
  });

  it('surfaces a command failure', async () => {
    const chat = fakeChat(async () => {
      throw new Error('permission denied');
    });
    const outcome = await runSlashCommand('/compact', { chat, conversationId: 'c1' });
    expect(outcome).toMatchObject({ handled: true, ok: false, code: 'COMPACT_FAILED', message: 'permission denied' });
  });

  it('reports unknown commands', async () => {
    const outcome = await runSlashCommand('/nope', { chat: fakeChat(), conversationId: 'c1' });
    expect(outcome).toMatchObject({ handled: true, ok: false, code: 'UNKNOWN_COMMAND' });
  });

  it('refuses room-only-unsupported commands', async () => {
    const outcome = await runSlashCommand('/compact', {
      chat: fakeChat(),
      conversationId: 'c1',
      roomId: 'r1',
    });
    expect(outcome).toMatchObject({ handled: true, ok: false, code: 'ROOM_UNSUPPORTED' });
  });
});

describe('registerSlashCommand', () => {
  it('registers a new command that is then discoverable and runnable', async () => {
    const run = vi.fn(async () => ({ handled: true as const, ok: true, message: 'done' }));
    registerSlashCommand({ name: 'TestCmd', description: 'test', run });

    expect(getSlashCommand('testcmd')?.name).toBe('testcmd');
    expect(listSlashCommands().some((c) => c.name === 'testcmd')).toBe(true);

    const outcome = await runSlashCommand('/testcmd', { chat: fakeChat(), conversationId: 'c1' });
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'c1' }), []);
    expect(outcome).toMatchObject({ handled: true, ok: true, message: 'done' });
  });
});
