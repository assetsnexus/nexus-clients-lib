// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type App } from 'vue';
import WorkAgentRoleBadge from './WorkAgentRoleBadge.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkAgentRoleBadge, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkAgentRoleBadge (Vue 3)', () => {
  it('renders the role label and tone', () => {
    const el = mount({ role: { role: 'scrum_master' } });
    expect(el.textContent).toContain('Scrum master');
    expect(el.querySelector('.nexus-work-role-badge--info')).not.toBeNull();
  });

  it('prefers a custom role title', () => {
    const el = mount({ role: { role: 'reviewer', customRole: { title: 'Release coordinator' } } });
    expect(el.textContent).toContain('Release coordinator');
  });
});
