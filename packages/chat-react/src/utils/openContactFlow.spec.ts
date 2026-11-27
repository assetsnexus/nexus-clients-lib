/**
 * Opening a contact must reuse the SDK's cache-first history loader, which also
 * hydrates the last Context/Cache meter — otherwise the header stays blank until
 * a new turn.
 */
import { describe, expect, it, vi } from 'vitest';
import type { NexusChat } from '@nexus/chat-core';
import { openContactThread } from './openContactFlow.js';

function fakeChat() {
  const state = { contacts: [], panels: [{ conversationId: null }], activePanelIndex: 0, conversationId: null };
  return {
    getState: () => state,
    openLatest: vi.fn(async () => ({ conversationId: 'c1', created: false })),
    loadThreadHistory: vi.fn(async () => ({ fromCache: false, fetched: 1 })),
    listMessages: vi.fn(async () => []),
    rehydrateTurns: vi.fn(),
    streamInit: vi.fn(async () => {}),
    observeSubAgents: vi.fn(),
    attachLiveGeneration: vi.fn(async () => ({ attached: false })),
  } as unknown as NexusChat;
}

describe('openContactThread', () => {
  it('loads history through the SDK loader so usage is hydrated', async () => {
    const chat = fakeChat();
    const res = await openContactThread(chat, 'agent-1');

    expect(res.conversationId).toBe('c1');
    expect(chat.loadThreadHistory).toHaveBeenCalledWith('c1', { limit: 50 });
    expect(chat.listMessages).not.toHaveBeenCalled();
    expect(chat.streamInit).toHaveBeenCalledWith({ conversationId: 'c1', contactId: 'agent-1' });
  });
});
