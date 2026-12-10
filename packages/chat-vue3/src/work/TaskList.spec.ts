// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import TaskList from './TaskList.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(TaskList, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('TaskList (Vue 3)', () => {
  it('renders rows and opens a task', () => {
    const onOpen = vi.fn();
    const el = mount({ tasks: [{ id: 't1', title: 'Follow up', status: 'in_progress', priority: 'high' }], onOpen });
    expect(el.textContent).toContain('Follow up');
    expect(el.textContent).toContain('In progress');
    (el.querySelector('.nexus-work-task-list__row') as HTMLElement).click();
    expect(onOpen).toHaveBeenCalledWith('t1');
  });

  it('shows the empty label', () => {
    const el = mount({ tasks: [], emptyLabel: 'Nothing' });
    expect(el.textContent).toContain('Nothing');
  });
});
