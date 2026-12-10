import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkRequestQueue } from './WorkRequestQueue.js';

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

describe('WorkRequestQueue', () => {
  it('renders requests and wires approve/reject', async () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const el = await mount(
      <WorkRequestQueue
        requests={[{ id: 'r1', kind: 'create_task', requesterLabel: 'Asset agent', note: 'Fix pump' }]}
        onApprove={onApprove}
        onReject={onReject}
      />,
    );
    expect(el.textContent).toContain('Asset agent');
    const buttons = el.querySelectorAll('button');
    await act(async () => {
      buttons[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      buttons[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onApprove).toHaveBeenCalledWith('r1');
    expect(onReject).toHaveBeenCalledWith('r1');
  });

  it('shows the empty label', async () => {
    const el = await mount(<WorkRequestQueue requests={[]} emptyLabel="None" />);
    expect(el.textContent).toContain('None');
  });
});
