import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkAgentRoleBadge } from './WorkAgentRoleBadge.js';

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

describe('WorkAgentRoleBadge', () => {
  it('renders the role label and tone', async () => {
    const el = await mount(<WorkAgentRoleBadge role={{ role: 'scrum_master' }} />);
    expect(el.textContent).toContain('Scrum master');
    expect(el.querySelector('.nexus-work-role-badge--info')).not.toBeNull();
  });

  it('prefers a custom role title', async () => {
    const el = await mount(
      <WorkAgentRoleBadge role={{ role: 'reviewer', customRole: { title: 'Release coordinator' } }} />,
    );
    expect(el.textContent).toContain('Release coordinator');
  });
});
