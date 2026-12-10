import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkGanttChart } from './WorkGanttChart.js';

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

describe('WorkGanttChart', () => {
  it('renders planned/actual/baseline bars and milestones', async () => {
    const el = await mount(
      <WorkGanttChart
        tasks={[
          {
            id: 't1',
            title: 'A',
            startDate: '2026-01-01',
            dueDate: '2026-01-10',
            createdAt: '2026-01-02',
            completedAt: '2026-01-12',
          },
        ]}
        baseline={{ entries: [{ taskId: 't1', startDate: '2026-01-01', dueDate: '2026-01-08' }] }}
        milestones={[{ id: 'm1', name: 'Beta', dueDate: '2026-01-05' }]}
      />,
    );
    expect(el.querySelector('.nexus-work-gantt__planned')).not.toBeNull();
    expect(el.querySelector('.nexus-work-gantt__actual')).not.toBeNull();
    expect(el.querySelector('.nexus-work-gantt__baseline')).not.toBeNull();
    expect(el.querySelector('.nexus-work-gantt__milestone')).not.toBeNull();
    expect(el.textContent).toContain('A');
  });

  it('shows the empty label', async () => {
    const el = await mount(<WorkGanttChart tasks={[]} emptyLabel="Nothing" />);
    expect(el.textContent).toContain('Nothing');
  });
});
