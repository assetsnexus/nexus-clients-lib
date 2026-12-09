// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import WorkTrashList from './WorkTrashList.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];

function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkTrashList, props);
  app.mount(host);
  apps.push(app);
  hosts.push(host);
  return host;
}

afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkTrashList (Vue 3)', () => {
  it('renders only deleted rows with restore/purge for an admin', () => {
    const onRestore = vi.fn();
    const onPurge = vi.fn();
    const el = mount({
      rows: [
        { id: 'a', title: 'A', deletedAt: new Date(), createdByUserId: 'u1' },
        { id: 'b', title: 'B' },
      ],
      actor: { userId: 'admin', orgId: 'o1', isOrgAdmin: true },
      orgName: 'Acme',
      onRestore,
      onPurge,
    });
    expect(el.textContent).toContain('A');
    expect(el.textContent).not.toContain('B');
    expect(el.textContent).toContain('Acme');
    expect(el.querySelectorAll('button').length).toBe(2);
    el.querySelectorAll('button')[0].click();
    expect(onRestore).toHaveBeenCalledWith('a');
  });

  it('shows the empty label when there is no trash', () => {
    const el = mount({
      rows: [{ id: 'a', title: 'A' }],
      actor: { userId: 'u1' },
      emptyLabel: 'Nothing here',
    });
    expect(el.textContent).toContain('Nothing here');
  });
});
