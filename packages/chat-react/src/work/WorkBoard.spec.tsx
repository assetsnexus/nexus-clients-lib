import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkBoard } from './WorkBoard.js';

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

describe('WorkBoard', () => {
  it('renders columns and cards', async () => {
    const el = await mount(
      <WorkBoard tasks={[{ id: 'a', title: 'A', status: 'open' }, { id: 'b', title: 'B', status: 'done' }]} />,
    );
    expect(el.querySelectorAll('.nexus-work-board__column').length).toBe(5);
    expect(el.textContent).toContain('A');
    expect(el.textContent).toContain('B');
  });

  it('calls onMove on drop', async () => {
    const onMove = vi.fn();
    const el = await mount(
      <WorkBoard tasks={[{ id: 'a', title: 'A', status: 'open', revision: 2 }]} onMove={onMove} />,
    );
    const card = el.querySelector('.nexus-work-board__card')!;
    const doneColumn = el.querySelectorAll('.nexus-work-board__column')[3];
    await act(async () => {
      card.dispatchEvent(new Event('dragstart', { bubbles: true }));
    });
    await act(async () => {
      doneColumn.dispatchEvent(new Event('drop', { bubbles: true }));
    });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toMatchObject({ taskId: 'a', status: 'done', expectedRevision: 2 });
  });
});
