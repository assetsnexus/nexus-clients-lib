import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkSearchPreview } from './WorkSearchPreview.js';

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

describe('WorkSearchPreview', () => {
  it('renders results and selects one', async () => {
    const onSelect = vi.fn();
    const el = await mount(
      <WorkSearchPreview
        results={[
          { id: 't1', kind: 'task', title: 'Fix pump', snippet: '…pump…' },
          { id: 'n1', kind: 'note', title: 'Idea' },
        ]}
        onSelect={onSelect}
      />,
    );
    expect(el.textContent).toContain('Fix pump');
    expect(el.textContent).toContain('pump');
    await act(async () => {
      el.querySelectorAll('.nexus-work-search-preview__row')[0].dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
    });
    expect(onSelect).toHaveBeenCalledWith('t1');
  });

  it('shows the preview empty label', async () => {
    const el = await mount(<WorkSearchPreview results={[]} previewEmptyLabel="Pick one" />);
    expect(el.textContent).toContain('Pick one');
  });
});
