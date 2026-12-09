import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkTrashList } from './WorkTrashList.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Root[] = [];
const containers: HTMLElement[] = [];

async function mount(ui: React.ReactElement): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(ui);
  });
  mounted.push(root);
  containers.push(container);
  return container;
}

afterEach(() => {
  while (mounted.length) act(() => mounted.pop()!.unmount());
  while (containers.length) containers.pop()!.remove();
});

describe('WorkTrashList', () => {
  it('renders only deleted rows with restore/purge for an admin', async () => {
    const rows = [
      { id: 'a', title: 'A', deletedAt: new Date(), createdByUserId: 'u1' },
      { id: 'b', title: 'B' },
    ];
    const el = await mount(
      <WorkTrashList
        rows={rows}
        actor={{ userId: 'admin', orgId: 'o1', isOrgAdmin: true }}
        orgName="Acme"
        onRestore={() => {}}
        onPurge={() => {}}
      />,
    );
    expect(el.textContent).toContain('A');
    expect(el.textContent).not.toContain('B');
    expect(el.textContent).toContain('Acme');
    expect(el.querySelectorAll('button').length).toBe(2);
  });

  it('shows the empty label when there is no trash', async () => {
    const el = await mount(
      <WorkTrashList
        rows={[{ id: 'a', title: 'A' }]}
        actor={{ userId: 'u1' }}
        emptyLabel="Nothing here"
      />,
    );
    expect(el.textContent).toContain('Nothing here');
  });
});
