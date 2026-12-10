import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ProjectList } from './ProjectList.js';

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

describe('ProjectList', () => {
  it('renders rows and opens a project', async () => {
    const onOpen = vi.fn();
    const el = await mount(
      <ProjectList projects={[{ id: 'p1', name: 'Launch', key: 'LAU', tasksCount: 3 }]} onOpen={onOpen} />,
    );
    expect(el.textContent).toContain('Launch');
    expect(el.textContent).toContain('3 tasks');
    await act(async () => {
      el.querySelector('.nexus-work-project-list__row')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onOpen).toHaveBeenCalledWith('p1');
  });
});
