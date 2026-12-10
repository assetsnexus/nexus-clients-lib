import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkAutomationStatusBadge } from './WorkAutomationStatusBadge.js';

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

describe('WorkAutomationStatusBadge', () => {
  it('renders active, paused and archived', async () => {
    const active = await mount(<WorkAutomationStatusBadge automation={{ status: 'active' }} />);
    expect(active.textContent).toContain('Active');
    expect(active.querySelector('.nexus-work-automation-badge--success')).not.toBeNull();

    const paused = await mount(<WorkAutomationStatusBadge automation={{ paused: true }} />);
    expect(paused.textContent).toContain('Paused');
    expect(paused.querySelector('.nexus-work-automation-badge--warning')).not.toBeNull();

    const archived = await mount(<WorkAutomationStatusBadge automation={{ status: 'archived' }} />);
    expect(archived.textContent).toContain('Archived');
  });
});
