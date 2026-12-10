import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DraftReviewQueue } from './DraftReviewQueue.js';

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

describe('DraftReviewQueue', () => {
  it('renders only review_pending drafts and wires actions', async () => {
    const onApprove = vi.fn();
    const el = await mount(
      <DraftReviewQueue
        drafts={[
          { id: 'a', targetKind: 'task', status: 'draft' },
          { id: 'b', targetKind: 'task', status: 'review_pending', authorLabel: 'Selene' },
        ]}
        onApprove={onApprove}
      />,
    );
    expect(el.textContent).toContain('Selene');
    expect(el.querySelectorAll('button').length).toBe(1);
    await act(async () => {
      el.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onApprove).toHaveBeenCalledWith('b');
  });

  it('shows the empty label', async () => {
    const el = await mount(<DraftReviewQueue drafts={[]} emptyLabel="Nothing" />);
    expect(el.textContent).toContain('Nothing');
  });
});
