import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkPhaseBoard } from './WorkPhaseBoard.js';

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

describe('WorkPhaseBoard', () => {
  it('renders phase columns plus an unassigned bucket', async () => {
    const el = await mount(
      <WorkPhaseBoard
        phases={[{ id: 'p1', name: 'Phase 1', order: 'a' }, { id: 'p2', name: 'Phase 2', order: 'b' }]}
        tasks={[
          { id: 't1', title: 'A', phaseId: 'p1' },
          { id: 't2', title: 'B', phaseId: 'p2' },
          { id: 't3', title: 'C', phaseId: null },
        ]}
      />,
    );
    expect(el.querySelectorAll('.nexus-work-phase-board__column').length).toBe(3);
    expect(el.textContent).toContain('Phase 1');
    expect(el.textContent).toContain('Unassigned');
  });

  it('calls onMove with the target phase on drop', async () => {
    const onMove = vi.fn();
    const el = await mount(
      <WorkPhaseBoard
        phases={[{ id: 'p1', name: 'Phase 1', order: 'a' }, { id: 'p2', name: 'Phase 2', order: 'b' }]}
        tasks={[{ id: 't1', title: 'A', phaseId: 'p1', revision: 3 }]}
        onMove={onMove}
      />,
    );
    const card = el.querySelector('.nexus-work-phase-board__card')!;
    const p2Column = el.querySelectorAll('.nexus-work-phase-board__column')[1];
    await act(async () => { card.dispatchEvent(new Event('dragstart', { bubbles: true })); });
    await act(async () => { p2Column.dispatchEvent(new Event('drop', { bubbles: true })); });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toMatchObject({ taskId: 't1', phaseId: 'p2', expectedRevision: 3 });
  });
});
