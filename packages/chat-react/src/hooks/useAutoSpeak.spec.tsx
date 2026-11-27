/**
 * useAutoSpeak — streaming flush + replay guard.
 *
 * These tests pin the three behaviours the user reported as broken:
 *  1. While the model is still streaming, completed sentences are spoken
 *     immediately (not only after the stream finishes).
 *  2. A history reload that re-delivers the same assistant text must not replay
 *     it minutes later.
 *  3. Turning auto-voice off cancels playback.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { VoiceActivityStore, DEFAULT_SPEECH_CHUNKING_CONFIG, hashContent, type ChatTurn } from '@nexus/chat-core';
import { useAutoSpeak } from './useAutoSpeak.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Spoken = { text: string };

function makeController(sink: Spoken[]) {
  return {
    speak: vi.fn(async (text: string) => {
      sink.push({ text });
    }),
    cancel: vi.fn(async () => undefined),
  };
}

function turn(id: string, text: string, role: 'assistant' | 'user' = 'assistant'): ChatTurn {
  return { id, role, text, createdAt: new Date().toISOString() } as ChatTurn;
}

type Harness = {
  controller: ReturnType<typeof makeController>;
  setTurns: (turns: ChatTurn[], streaming: boolean) => void;
  setAutoVoice: (on: boolean) => void;
  unmount: () => void;
};

function mountHarness(opts: {
  store: VoiceActivityStore;
  sink: Spoken[];
  conversationId?: string;
  initialTurns?: ChatTurn[];
  initialStreaming?: boolean;
  initialAutoVoice?: boolean;
}): Harness {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const controller = makeController(opts.sink);

  let turns = opts.initialTurns ?? [];
  let streaming = opts.initialStreaming ?? false;
  let autoVoice = opts.initialAutoVoice ?? true;
  let rerender: () => void = () => undefined;

  function Harness() {
    const [, setTick] = useState(0);
    rerender = () => setTick((v) => v + 1);
    useAutoSpeak({
      conversationId: opts.conversationId ?? 'conv-1',
      agentId: 'agent-1',
      createController: () => controller,
      turns,
      streaming,
      autoVoice,
      // Tests use short replies; cut on every sentence so the streaming flush is
      // observable (production keeps the 160-char minimum).
      chunkingConfig: { ...DEFAULT_SPEECH_CHUNKING_CONFIG, minChunkChars: 1 },
      store: opts.store,
    });
    return null;
  }

  act(() => {
    root.render(<Harness />);
  });

  return {
    controller,
    setTurns: (next, nextStreaming) => {
      turns = next;
      streaming = nextStreaming;
      act(() => rerender());
    },
    setAutoVoice: (on) => {
      autoVoice = on;
      act(() => rerender());
    },
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

const mounted: Harness[] = [];
afterEach(() => {
  while (mounted.length) mounted.pop()?.unmount();
  // The store persists the spoken/local-turn fingerprints; clear them so one
  // test's "already spoken" does not leak into the next.
  try {
    localStorage.clear();
  } catch {
    /* no storage in this environment */
  }
});

describe('useAutoSpeak streaming flush', () => {
  it('speaks a completed sentence while the model is still streaming', async () => {
    const sink: Spoken[] = [];
    const store = new VoiceActivityStore();
    const h = mountHarness({
      store,
      sink,
      initialTurns: [turn('a1', 'Hello there.')],
      initialStreaming: true,
      initialAutoVoice: true,
    });
    mounted.push(h);

    await act(async () => {
      await Promise.resolve();
    });

    expect(sink.map((s) => s.text)).toContain('Hello there.');
  });

  it('speaks only the new tail as more text streams in', async () => {
    const sink: Spoken[] = [];
    const store = new VoiceActivityStore();
    const h = mountHarness({
      store,
      sink,
      initialTurns: [turn('a1', 'Hello there.')],
      initialStreaming: true,
      initialAutoVoice: true,
    });
    mounted.push(h);

    await act(async () => {
      await Promise.resolve();
    });

    h.setTurns([turn('a1', 'Hello there. How are you?')], true);
    await act(async () => {
      await Promise.resolve();
    });

    expect(sink.map((s) => s.text)).toEqual(['Hello there.', 'How are you?']);
  });

  it('does not replay the same text after a history reload (id churn)', async () => {
    const sink: Spoken[] = [];
    const store = new VoiceActivityStore();
    const h = mountHarness({
      store,
      sink,
      initialTurns: [turn('a1', 'Hello there.')],
      initialStreaming: false,
      initialAutoVoice: true,
    });
    mounted.push(h);

    await act(async () => {
      await Promise.resolve();
    });
    expect(sink.map((s) => s.text)).toEqual(['Hello there.']);

    // History reload re-delivers the same text under a new turn id.
    h.setTurns([turn('a2', 'Hello there.')], false);
    await act(async () => {
      await Promise.resolve();
    });

    expect(sink.map((s) => s.text)).toEqual(['Hello there.']);
  });

  it('cancels playback when auto-voice is turned off', async () => {
    const sink: Spoken[] = [];
    const store = new VoiceActivityStore();
    const h = mountHarness({
      store,
      sink,
      initialTurns: [turn('a1', 'Hello there.')],
      initialStreaming: false,
      initialAutoVoice: true,
    });
    mounted.push(h);

    await act(async () => {
      await Promise.resolve();
    });

    h.setAutoVoice(false);
    await act(async () => {
      await Promise.resolve();
    });

    expect(h.controller.cancel).toHaveBeenCalled();
  });

  it('does not autoplay a reply to a user turn sent from another client', async () => {
    const sink: Spoken[] = [];
    const store = new VoiceActivityStore();
    const h = mountHarness({
      store,
      sink,
      initialTurns: [turn('u1', 'sent from the portal', 'user'), turn('a1', 'Hello there.')],
      initialStreaming: false,
      initialAutoVoice: true,
    });
    mounted.push(h);
    await act(async () => {
      await Promise.resolve();
    });
    expect(sink).toHaveLength(0);
  });

  it('autoplays a reply to a user turn this client sent', async () => {
    const sink: Spoken[] = [];
    const store = new VoiceActivityStore();
    store.markLocalUserTurn('conv-1', hashContent('sent here'));
    const h = mountHarness({
      store,
      sink,
      initialTurns: [turn('u1', 'sent here', 'user'), turn('a1', 'Hello there.')],
      initialStreaming: false,
      initialAutoVoice: true,
    });
    mounted.push(h);
    await act(async () => {
      await Promise.resolve();
    });
    expect(sink.map((s) => s.text)).toEqual(['Hello there.']);
  });

  it('soft-disables autoplay after the idle timeout', async () => {
    const sink: Spoken[] = [];
    const store = new VoiceActivityStore();
    // Last local activity 20 minutes ago, timeout 15 minutes → standby.
    store.noteLocalActivity(Date.now() - 20 * 60 * 1000);
    const h = mountHarness({
      store,
      sink,
      initialTurns: [turn('a1', 'Hello there.')],
      initialStreaming: false,
      initialAutoVoice: true,
    });
    mounted.push(h);
    await act(async () => {
      await Promise.resolve();
    });
    expect(sink).toHaveLength(0);
  });

  it('persists the spoken guard across store instances (expiring)', () => {
    const first = new VoiceActivityStore();
    first.markSpoken('conv-1', 'key-1');
    first.close();
    const second = new VoiceActivityStore();
    expect(second.isSpoken('conv-1', 'key-1')).toBe(true);
    second.close();
  });
});
