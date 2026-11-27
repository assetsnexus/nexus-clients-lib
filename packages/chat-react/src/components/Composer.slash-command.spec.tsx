/**
 * Composer slash-command rail.
 *
 * A `/command` typed into the composer must run a chat action (here `/compact`)
 * instead of being sent to the agent as a message, and an ordinary message that
 * merely contains a slash must still send normally.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { NexusChat } from '@nexus/chat-core';
import { Composer } from './Composer.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeFakeChat(compact: () => Promise<{ conversationId: string; compacted: boolean }>) {
  const state = { turns: [], conversationId: 'c1', calls: [] };
  return {
    sendMessage: vi.fn(async () => ({ ok: true, conversationId: 'c1' })),
    compactConversation: vi.fn(compact),
    getState: () => state,
    subscribe: () => () => {},
    discardLocalUnsentTurns: vi.fn(),
    hasLiveStream: () => false,
    getVoiceSurface: () => null,
    cancelConversation: vi.fn(async () => ({ cancelled: true, generationInProgress: false })),
    registerTool: vi.fn(),
    unregisterTool: vi.fn(),
  } as unknown as NexusChat;
}

const sendQueue = {
  enqueue: vi.fn(() => 'q1'),
  items: () => [],
} as unknown as Parameters<typeof Composer>[0]['sendQueue'];

type Mounted = { container: HTMLElement; root: Root; unmount: () => void };
const mounted: Mounted[] = [];

async function mountComposer(chat: NexusChat): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <Composer chat={chat} contacts={[]} conversationId="c1" sendQueue={sendQueue} threadKey="c1" />,
    );
  });
  mounted.push({
    container,
    root,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  });
  return container;
}

async function typeAndPressEnter(container: HTMLElement, text: string) {
  const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    )?.set;
    setter?.call(textarea, text);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount();
  vi.clearAllMocks();
});

describe('Composer slash commands', () => {
  it('runs /compact instead of sending a message', async () => {
    const chat = makeFakeChat(async () => ({ conversationId: 'c1', compacted: true }));
    const container = await mountComposer(chat);

    await typeAndPressEnter(container, '/compact');

    expect(chat.compactConversation).toHaveBeenCalledWith({ conversationId: 'c1' });
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Older context was folded.');
  });

  it('sends an ordinary message that contains a slash', async () => {
    const chat = makeFakeChat(async () => ({ conversationId: 'c1', compacted: true }));
    const container = await mountComposer(chat);

    await typeAndPressEnter(container, 'see https://example.com/compact');

    expect(chat.compactConversation).not.toHaveBeenCalled();
    expect(chat.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('shows a failure message when compaction is refused', async () => {
    const chat = makeFakeChat(async () => {
      throw new Error('permission denied');
    });
    const container = await mountComposer(chat);

    await typeAndPressEnter(container, '/compact');

    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(container.textContent).toContain('permission denied');
  });
});
