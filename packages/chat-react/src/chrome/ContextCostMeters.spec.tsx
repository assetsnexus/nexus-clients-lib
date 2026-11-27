/**
 * Context dialog Compact button.
 *
 * The dialog must offer compaction whenever the app knows the active
 * conversation — even if the panel object has not caught up yet (its
 * `conversationId` can lag `state.conversationId` right after a thread opens).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { NexusChat } from '@nexus/chat-core';
import { ContextCostMeters } from './ContextCostMeters.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fakeChat() {
  return {
    compactConversation: vi.fn(async (opts: { conversationId: string }) => ({
      conversationId: opts.conversationId,
      compacted: true,
    })),
  } as unknown as NexusChat;
}

type Mounted = { container: HTMLElement; root: Root; unmount: () => void };
const mounted: Mounted[] = [];

async function mount(props: Parameters<typeof ContextCostMeters>[0]): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<ContextCostMeters {...props} />);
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

function findButton(container: HTMLElement, label: string): HTMLButtonElement | null {
  return (
    Array.from(container.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === label,
    ) as HTMLButtonElement | undefined
  ) ?? null;
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount();
  vi.clearAllMocks();
});

describe('ContextCostMeters compact button', () => {
  it('shows Compact when only the app-level conversationId is known', async () => {
    const chat = fakeChat();
    const container = await mount({ panel: null, chat, conversationId: 'c1' });

    const meter = container.querySelector('[data-nexus-context]') as HTMLButtonElement;
    await act(async () => meter.click());

    const compact = findButton(container, 'Compact');
    expect(compact).not.toBeNull();

    await act(async () => compact!.click());
    expect(chat.compactConversation).toHaveBeenCalledWith({ conversationId: 'c1' });
  });

  it('hides Compact when there is no conversation', async () => {
    const container = await mount({ panel: null, chat: fakeChat(), conversationId: null });
    const meter = container.querySelector('[data-nexus-context]') as HTMLButtonElement;
    await act(async () => meter.click());
    expect(findButton(container, 'Compact')).toBeNull();
  });

  it('hides Compact in a room', async () => {
    const container = await mount({
      panel: { roomId: 'r1' } as never,
      chat: fakeChat(),
      conversationId: 'c1',
    });
    const meter = container.querySelector('[data-nexus-context]') as HTMLButtonElement;
    await act(async () => meter.click());
    expect(findButton(container, 'Compact')).toBeNull();
  });
});
