import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TaskList } from './TaskList.js';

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

describe('TaskList', () => {
  it('renders rows and opens a task', async () => {
    const onOpen = vi.fn();
    const el = await mount(
      <TaskList tasks={[{ id: 't1', title: 'Follow up', status: 'in_progress', priority: 'high' }]} onOpen={onOpen} />,
    );
    expect(el.textContent).toContain('Follow up');
    expect(el.textContent).toContain('In progress');
    await act(async () => {
      el.querySelector('.nexus-work-task-list__row')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onOpen).toHaveBeenCalledWith('t1');
  });

  it('shows the empty label', async () => {
    const el = await mount(<TaskList tasks={[]} emptyLabel="Nothing" />);
    expect(el.textContent).toContain('Nothing');
  });
});
