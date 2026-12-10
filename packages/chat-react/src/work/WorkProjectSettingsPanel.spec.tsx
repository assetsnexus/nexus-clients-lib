import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkProjectSettingsPanel } from './WorkProjectSettingsPanel.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Root[] = [];
const containers: HTMLElement[] = [];

async function mount(ui: React.ReactElement): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(ui);
  });
  mounted.push(root);
  containers.push(container);
  return container;
}

afterEach(() => {
  while (mounted.length) act(() => mounted.pop()!.unmount());
  while (containers.length) containers.pop()!.remove();
});

function baseProps() {
  return {
    agents: [
      { id: 'a1', agentName: 'Selene', role: 'project_manager', rights: 'draft' as const, status: 'active' as const },
    ],
    automation: { recap: { kind: 'weekly' }, paused: false },
    scrum: {},
    assignableAgents: [{ id: 've1', name: 'Selene' }],
    onAssignAgent: vi.fn(),
    onRemoveAgent: vi.fn(),
    onUpdateAutomation: vi.fn(),
    onUpdateScrum: vi.fn(),
  };
}

describe('WorkProjectSettingsPanel', () => {
  it('renders the agents list and removes an agent', async () => {
    const props = baseProps();
    const el = await mount(<WorkProjectSettingsPanel {...props} />);
    expect(el.textContent).toContain('Selene');
    expect(el.textContent).toContain('Draft only');
    const remove = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Remove')!;
    await act(async () => {
      remove.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(props.onRemoveAgent).toHaveBeenCalledWith('a1');
  });

  it('updates the recap frequency', async () => {
    const props = baseProps();
    const el = await mount(<WorkProjectSettingsPanel {...props} />);
    const recap = el.querySelectorAll('select')[0] as HTMLSelectElement;
    await act(async () => {
      recap.value = 'daily';
      recap.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(props.onUpdateAutomation).toHaveBeenCalledWith(
      expect.objectContaining({ recap: expect.objectContaining({ kind: 'daily' }) }),
    );
  });

  it('toggles pause', async () => {
    const props = baseProps();
    const el = await mount(<WorkProjectSettingsPanel {...props} />);
    const pause = el.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await act(async () => {
      pause.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(props.onUpdateAutomation).toHaveBeenCalledWith(
      expect.objectContaining({ paused: true }),
    );
  });

  it('opens the assign dialog from Add agent', async () => {
    const props = baseProps();
    const el = await mount(<WorkProjectSettingsPanel {...props} />);
    const add = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add agent'),
    )!;
    await act(async () => {
      add.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
