import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkHistory } from './WorkHistory.js';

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

describe('WorkHistory', () => {
  it('renders events with the resolved editor label', async () => {
    const el = await mount(
      <WorkHistory
        events={[{ id: 'e1', action: 'status_changed', editorRef: { kind: 'agent', displayName: 'Selene' } }]}
      />,
    );
    expect(el.textContent).toContain('status_changed');
    expect(el.textContent).toContain('Selene');
  });

  it('shows the empty label', async () => {
    const el = await mount(<WorkHistory events={[]} emptyLabel="None" />);
    expect(el.textContent).toContain('None');
  });
});
