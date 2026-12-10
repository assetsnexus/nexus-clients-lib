import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ProjectDetail } from './ProjectDetail.js';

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

describe('ProjectDetail', () => {
  it('renders milestones and federated shares', async () => {
    const el = await mount(
      <ProjectDetail
        project={{
          id: 'p1',
          name: 'Launch',
          key: 'LAU',
          tasksCount: 3,
          milestones: [{ id: 'm1', name: 'Beta', status: 'open' }],
          shares: [{ id: 's1', target: { kind: 'org', regionId: 'eu-west' }, access: 'read' }],
        }}
      />,
    );
    expect(el.textContent).toContain('Launch');
    expect(el.textContent).toContain('Beta');
    expect(el.textContent).toContain('Federated');
  });
});
