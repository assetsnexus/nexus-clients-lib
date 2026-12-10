// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import ProjectList from './ProjectList.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(ProjectList, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('ProjectList (Vue 3)', () => {
  it('renders rows and opens a project', () => {
    const onOpen = vi.fn();
    const el = mount({ projects: [{ id: 'p1', name: 'Launch', key: 'LAU', tasksCount: 3 }], onOpen });
    expect(el.textContent).toContain('Launch');
    expect(el.textContent).toContain('3 tasks');
    (el.querySelector('.nexus-work-project-list__row') as HTMLElement).click();
    expect(onOpen).toHaveBeenCalledWith('p1');
  });
});
