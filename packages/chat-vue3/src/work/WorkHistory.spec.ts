// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type App } from 'vue';
import WorkHistory from './WorkHistory.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkHistory, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkHistory (Vue 3)', () => {
  it('renders events with the resolved editor label', () => {
    const el = mount({
      events: [{ id: 'e1', action: 'status_changed', editorRef: { kind: 'agent', displayName: 'Selene' } }],
    });
    expect(el.textContent).toContain('status_changed');
    expect(el.textContent).toContain('Selene');
  });

  it('shows the empty label', () => {
    const el = mount({ events: [], emptyLabel: 'None' });
    expect(el.textContent).toContain('None');
  });
});
