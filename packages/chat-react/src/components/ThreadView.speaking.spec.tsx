/**
 * ThreadView speaking UI.
 *
 * While a turn is being spoken (auto-voice or a live call), the matching chat
 * bubble must be highlighted and carry a compact control row (stop / auto-voice
 * toggle / voice settings) without shifting the layout. These tests pin the
 * affordances and the callback wiring.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ChatTurn } from '@nexus/chat-core';
import { ThreadView } from './ThreadView.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function turns(...specs: Array<{ id: string; role?: 'user' | 'assistant'; text?: string }>): ChatTurn[] {
  return specs.map((s) => ({
    id: s.id,
    role: s.role ?? 'assistant',
    text: s.text ?? s.id,
  })) as unknown as ChatTurn[];
}

type Mounted = { container: HTMLElement; root: Root; unmount: () => void };
const mounted: Mounted[] = [];

function mount(props: React.ComponentProps<typeof ThreadView>): Mounted {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<ThreadView {...props} />);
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
  return entry;
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount();
  vi.clearAllMocks();
});

function turnEl(container: HTMLElement, id: string): HTMLElement {
  const el = container.querySelector(`[data-turn-id="${id}"]`);
  if (!el) throw new Error(`turn ${id} not found`);
  return el as HTMLElement;
}

describe('ThreadView speaking UI', () => {
  it('highlights the speaking turn and leaves the others untouched', () => {
    const entry = mount({
      turns: turns({ id: 'a' }, { id: 'b' }),
      speakingTurnId: 'b',
    });
    expect(turnEl(entry.container, 'b').className).toContain('nexus-chat__turn--speaking');
    expect(turnEl(entry.container, 'a').className).not.toContain('nexus-chat__turn--speaking');
  });

  it('renders the compact control row only on the speaking turn', () => {
    const entry = mount({
      turns: turns({ id: 'a' }, { id: 'b' }),
      speakingTurnId: 'b',
      onCancelSpeak: vi.fn(),
      onToggleAutoVoice: vi.fn(),
      onOpenVoiceSettings: vi.fn(),
    });
    expect(turnEl(entry.container, 'b').querySelector('.nexus-chat__speaking-controls')).not.toBeNull();
    expect(turnEl(entry.container, 'a').querySelector('.nexus-chat__speaking-controls')).toBeNull();
  });

  it('wires stop, auto-voice toggle and settings to their callbacks', () => {
    const onCancelSpeak = vi.fn();
    const onToggleAutoVoice = vi.fn();
    const onOpenVoiceSettings = vi.fn();
    const entry = mount({
      turns: turns({ id: 'a' }),
      speakingTurnId: 'a',
      autoVoice: true,
      onCancelSpeak,
      onToggleAutoVoice,
      onOpenVoiceSettings,
    });
    const controls = turnEl(entry.container, 'a').querySelector('.nexus-chat__speaking-controls') as HTMLElement;
    const buttons = Array.from(controls.querySelectorAll('button'));
    expect(buttons).toHaveLength(3);
    act(() => buttons[0].click());
    expect(onCancelSpeak).toHaveBeenCalledTimes(1);
    act(() => buttons[1].click());
    expect(onToggleAutoVoice).toHaveBeenCalledTimes(1);
    act(() => buttons[2].click());
    expect(onOpenVoiceSettings).toHaveBeenCalledTimes(1);
  });

  it('shows the auto-voice state on the toggle', () => {
    const on = mount({ turns: turns({ id: 'a' }), speakingTurnId: 'a', autoVoice: true });
    const onToggle = turnEl(on.container, 'a').querySelectorAll('button')[1];
    expect(onToggle.getAttribute('aria-pressed')).toBe('true');
    on.unmount();
    const off = mount({ turns: turns({ id: 'a' }), speakingTurnId: 'a', autoVoice: false });
    const offToggle = turnEl(off.container, 'a').querySelectorAll('button')[1];
    expect(offToggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('renders no controls when nothing is speaking', () => {
    const entry = mount({ turns: turns({ id: 'a' }), speakingTurnId: null });
    expect(entry.container.querySelector('.nexus-chat__speaking-controls')).toBeNull();
  });
});
