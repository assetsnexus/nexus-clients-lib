/**
 * TtsSettingsDialog — the quick per-agent voice dialog opened from the
 * "Auto voice" control.
 *
 * It must resolve the same chain the speak rail uses (contact override → agent
 * profile default → app fallback → subscription) and expose save / reset / test
 * on the existing `anx.agents.contact-tts.*` + `anx.inference.tts.*` commands.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TtsSettingsDialog, TTS_DIALOG_TEST_PHRASE } from './TtsSettingsDialog.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Sent = { command: string; payload?: Record<string, unknown> };
type Handler = (payload?: Record<string, unknown>) => unknown;

function makeClient(overrides: Record<string, Handler> = {}) {
  const sent: Sent[] = [];
  const send = vi.fn(async (command: string, payload?: Record<string, unknown>) => {
    sent.push({ command, payload });
    const handler = overrides[command];
    if (handler) return handler(payload);
    switch (command) {
      case 'anx.agents.contact-tts.get':
        return {
          ok: true,
          data: {
            agentId: 'agent-1',
            canAdjust: true,
            ttsModelId: null,
            ttsVoicePreset: null,
            effectiveTtsModelId: 'agent-tts',
            effectiveVoicePreset: 'agent-voice',
          },
        };
      case 'anx.inference.stt.models.list':
        return {
          ok: true,
          data: {
            models: [
              { id: 'm1', displayName: 'Model One', modality: 'tts', runnable: true },
              { id: 'm2', displayName: 'Model Two', modality: 'tts', runnable: true },
            ],
          },
        };
      case 'anx.inference.tts.voices.list':
        return { ok: true, data: { voices: [{ id: 'v1', title: 'Voice One' }] } };
      case 'anx.agents.contact-tts.set':
        return {
          ok: true,
          data: {
            agentId: 'agent-1',
            canAdjust: true,
            ttsModelId: payload?.ttsModelId ?? null,
            ttsVoicePreset: payload?.ttsVoicePreset ?? null,
            effectiveTtsModelId: payload?.ttsModelId ?? 'agent-tts',
            effectiveVoicePreset: payload?.ttsVoicePreset ?? 'agent-voice',
          },
        };
      case 'anx.agents.contact-tts.clear':
        return {
          ok: true,
          data: {
            agentId: 'agent-1',
            canAdjust: true,
            ttsModelId: null,
            ttsVoicePreset: null,
            effectiveTtsModelId: 'agent-tts',
            effectiveVoicePreset: 'agent-voice',
          },
        };
      case 'anx.inference.tts.create':
        return {
          ok: true,
          data: { workloadId: 'w1', status: 'completed', audioUrl: 'data:audio/mp3;base64,AAA' },
        };
      default:
        return { ok: true, data: {} };
    }
  });
  return { client: { send } as never, sent, send };
}

type Mounted = { container: HTMLElement; root: Root; unmount: () => void };
const mounted: Mounted[] = [];

function mount(opts: {
  overrides?: Record<string, Handler>;
  props?: Partial<Parameters<typeof TtsSettingsDialog>[0]>;
} = {}) {
  const { client, sent } = makeClient(opts.overrides);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <TtsSettingsDialog
        open
        onClose={() => undefined}
        client={client}
        agentId="agent-1"
        agentName="Selene"
        {...opts.props}
      />,
    );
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
  return { entry, sent };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function buttonByText(container: HTMLElement, text: string): HTMLButtonElement | null {
  return (
    Array.from(container.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === text,
    ) ?? null
  );
}

beforeEach(() => {
  // jsdom has no media pipeline; `playAudioUrl` calls `play()`.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount();
  vi.restoreAllMocks();
});

describe('TtsSettingsDialog', () => {
  it('shows the agent profile default when there is no override', async () => {
    const { entry } = mount();
    await flush();
    expect(entry.container.textContent).toContain('Voice · Selene');
    expect(entry.container.textContent).toContain('Agent default');
    expect(entry.container.textContent).toContain('agent-tts');
    expect(entry.container.textContent).toContain('agent-voice');
  });

  it('saves an override through contact-tts.set', async () => {
    const { entry, sent } = mount();
    await flush();
    const select = entry.container.querySelector('select') as HTMLSelectElement;
    act(() => {
      select.value = 'm2';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flush();
    const save = buttonByText(entry.container, 'Save');
    expect(save).not.toBeNull();
    act(() => save!.click());
    await flush();
    const setCall = sent.find((s) => s.command === 'anx.agents.contact-tts.set');
    expect(setCall?.payload).toMatchObject({ agentId: 'agent-1', ttsModelId: 'm2' });
    expect(entry.container.textContent).toContain('Voice saved.');
  });

  it('resets an override through contact-tts.clear', async () => {
    const { entry, sent } = mount({
      overrides: {
        'anx.agents.contact-tts.get': () => ({
          ok: true,
          data: {
            agentId: 'agent-1',
            canAdjust: true,
            ttsModelId: 'm1',
            ttsVoicePreset: 'v1',
            effectiveTtsModelId: 'm1',
            effectiveVoicePreset: 'v1',
          },
        }),
      },
    });
    await flush();
    const reset = buttonByText(entry.container, 'Reset');
    expect(reset?.disabled).toBe(false);
    act(() => reset!.click());
    await flush();
    expect(sent.some((s) => s.command === 'anx.agents.contact-tts.clear')).toBe(true);
    expect(entry.container.textContent).toContain('Reset to the agent default.');
  });

  it('tests the effective voice through tts.create', async () => {
    const { entry, sent } = mount();
    await flush();
    const test = buttonByText(entry.container, 'Test voice');
    expect(test).not.toBeNull();
    act(() => test!.click());
    await flush();
    const create = sent.find((s) => s.command === 'anx.inference.tts.create');
    expect(create?.payload).toMatchObject({ model: 'agent-tts', text: TTS_DIALOG_TEST_PHRASE });
    expect(entry.container.textContent).not.toContain('The voice test failed.');
  });

  it('hides the override editor for an agent owner', async () => {
    const { entry } = mount({
      overrides: {
        'anx.agents.contact-tts.get': () => ({
          ok: true,
          data: {
            agentId: 'agent-1',
            isOwner: true,
            canAdjust: false,
            ttsModelId: null,
            effectiveTtsModelId: 'agent-tts',
            effectiveVoicePreset: 'agent-voice',
          },
        }),
      },
    });
    await flush();
    expect(entry.container.textContent).toContain('agent profile');
    expect(buttonByText(entry.container, 'Save')).toBeNull();
    // Test is still available for the profile default.
    expect(buttonByText(entry.container, 'Test voice')).not.toBeNull();
  });
});
