/**
 * VoiceActivityIcon — the per-conversation microphone affordance in the
 * conversation list.
 *
 * The icon is event-driven: it reads the shared store and reacts to changes
 * without the host wiring anything. Clicking it toggles auto-voice when idle
 * and cancels playback while the agent is speaking.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { VoiceActivityStore } from '@nexus/chat-core';
import { VoiceActivityIcon } from './VoiceActivityIcon.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Mounted = { container: HTMLElement; root: Root; unmount: () => void };
const mounted: Mounted[] = [];
const stores: VoiceActivityStore[] = [];

function mount(conversationId: string): { entry: Mounted; store: VoiceActivityStore } {
  const store = new VoiceActivityStore();
  stores.push(store);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<VoiceActivityIcon conversationId={conversationId} store={store} />);
  });
  const entry: Mounted = {
    container,
    root,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
  mounted.push(entry);
  return { entry, store };
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount();
  while (stores.length) stores.pop()!.close();
  // jsdom keeps localStorage across tests in a file; the store persists the
  // per-conversation flag there, so clear it or the next mount starts "on".
  try {
    localStorage.clear();
  } catch {
    /* no storage in this environment */
  }
});

describe('VoiceActivityIcon', () => {
  it('renders nothing when auto-voice is off', () => {
    const { entry } = mount('c1');
    expect(entry.container.querySelector('button')).toBeNull();
  });

  it('shows the icon once auto-voice is enabled, and disables it on click', () => {
    const { entry, store } = mount('c1');
    act(() => store.setAutoVoice('c1', true));
    const button = entry.container.querySelector('button')!;
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.className).toContain('is-on');
    act(() => button.click());
    expect(store.getState('c1').autoVoice).toBe(false);
    expect(entry.container.querySelector('button')).toBeNull();
  });

  it('cancels playback on click while speaking', () => {
    const { entry, store } = mount('c1');
    act(() => store.speakingStart('c1', 'turn-1', 'hello'));
    const button = entry.container.querySelector('button')!;
    expect(button.className).toContain('is-speaking');
    act(() => button.click());
    expect(store.getState('c1').speaking).toBe(false);
  });

  it('reflects a toggle made elsewhere (event rail)', () => {
    const { entry, store } = mount('c1');
    expect(entry.container.querySelector('button')).toBeNull();
    act(() => store.setAutoVoice('c1', true));
    expect(entry.container.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('ignores events for other conversations', () => {
    const { entry, store } = mount('c1');
    act(() => store.setAutoVoice('c2', true));
    expect(entry.container.querySelector('button')).toBeNull();
  });
});
