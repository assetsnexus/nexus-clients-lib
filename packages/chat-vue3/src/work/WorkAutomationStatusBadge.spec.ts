// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type App } from 'vue';
import WorkAutomationStatusBadge from './WorkAutomationStatusBadge.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkAutomationStatusBadge, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkAutomationStatusBadge (Vue 3)', () => {
  it('renders active, paused and archived', () => {
    const active = mount({ automation: { status: 'active' } });
    expect(active.textContent).toContain('Active');
    expect(active.querySelector('.nexus-work-automation-badge--success')).not.toBeNull();

    const paused = mount({ automation: { paused: true } });
    expect(paused.textContent).toContain('Paused');
    expect(paused.querySelector('.nexus-work-automation-badge--warning')).not.toBeNull();

    const archived = mount({ automation: { status: 'archived' } });
    expect(archived.textContent).toContain('Archived');
  });
});
