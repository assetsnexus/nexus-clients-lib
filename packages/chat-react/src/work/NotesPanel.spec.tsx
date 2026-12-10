import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NotesPanel } from './NotesPanel.js';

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

describe('NotesPanel', () => {
  it('renders annotations and mines a fresh note', async () => {
    const onMine = vi.fn();
    const el = await mount(
      <NotesPanel
        notes={[
          { id: 'n1', title: 'Idea', noteType: 'knowledge', lifecycle: 'fresh', priority: 'high', tags: ['x'], agentFacing: true },
          { id: 'n2', title: 'Done', lifecycle: 'mined' },
        ]}
        onMine={onMine}
      />,
    );
    expect(el.textContent).toContain('knowledge');
    expect(el.textContent).toContain('agent-facing');
    expect(el.textContent).toContain('x');
    // Only the fresh note has a Mine button.
    expect(el.querySelectorAll('button').length).toBe(1);
    await act(async () => {
      el.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onMine).toHaveBeenCalledWith('n1');
  });

  it('shows the empty label', async () => {
    const el = await mount(<NotesPanel notes={[]} emptyLabel="None" />);
    expect(el.textContent).toContain('None');
  });
});
