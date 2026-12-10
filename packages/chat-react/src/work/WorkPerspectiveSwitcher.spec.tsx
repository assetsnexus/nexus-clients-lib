import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkPerspectiveSwitcher } from './WorkPerspectiveSwitcher.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mounted: Root[] = [];
const containers: HTMLElement[] = [];
async function mount(ui: React.ReactElement): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(ui); });
  mounted.push(root); containers.push(container);
  return container;
}
afterEach(() => {
  while (mounted.length) act(() => mounted.pop()!.unmount());
  while (containers.length) containers.pop()!.remove();
});

describe('WorkPerspectiveSwitcher', () => {
  it('renders tabs and reports changes', async () => {
    const onChange = vi.fn();
    const el = await mount(
      <WorkPerspectiveSwitcher
        value="gantt"
        options={[{ id: 'gantt', label: 'Gantt' }, { id: 'kanban', label: 'Kanban' }]}
        onChange={onChange}
      />,
    );
    expect(el.textContent).toContain('Gantt');
    await act(async () => {
      el.querySelectorAll('button')[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('kanban');
  });
});
