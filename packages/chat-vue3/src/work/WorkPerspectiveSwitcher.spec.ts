// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import WorkPerspectiveSwitcher from './WorkPerspectiveSwitcher.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkPerspectiveSwitcher, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkPerspectiveSwitcher (Vue 3)', () => {
  it('renders tabs and emits change', () => {
    const onChange = vi.fn();
    const el = mount({ value: 'gantt', options: [{ id: 'gantt', label: 'Gantt' }, { id: 'kanban', label: 'Kanban' }], onChange });
    expect(el.textContent).toContain('Gantt');
    (el.querySelectorAll('button')[1] as HTMLElement).click();
    expect(onChange).toHaveBeenCalledWith('kanban');
  });
});
