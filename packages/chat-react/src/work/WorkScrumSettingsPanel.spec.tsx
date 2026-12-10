import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkScrumSettingsPanel } from './WorkScrumSettingsPanel.js';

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

describe('WorkScrumSettingsPanel', () => {
  it('renders existing ceremonies and saves the config', async () => {
    const onSave = vi.fn();
    const el = await mount(
      <WorkScrumSettingsPanel
        config={{
          ceremonies: [{ kind: 'weekly', hour: 10, dayOfWeek: 2 }],
          meetingProvider: 'zoom',
          updateDeadlineHours: 12,
          agentSelfInvite: true,
        }}
        onSave={onSave}
      />,
    );
    expect(el.textContent).toContain('Ceremonies');
    const save = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save scrum'),
    )!;
    await act(async () => {
      save.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({
      meetingProvider: 'zoom',
      updateDeadlineHours: 12,
      agentSelfInvite: true,
    });
    expect(onSave.mock.calls[0][0].ceremonies).toHaveLength(1);
  });

  it('adds a ceremony', async () => {
    const el = await mount(<WorkScrumSettingsPanel config={{}} onSave={vi.fn()} />);
    const add = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add ceremony'),
    )!;
    await act(async () => {
      add.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(el.querySelectorAll('.nexus-work-scrum__row').length).toBe(1);
  });
});
