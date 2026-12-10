// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type App } from 'vue';
import ProjectDetail from './ProjectDetail.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(ProjectDetail, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('ProjectDetail (Vue 3)', () => {
  it('renders milestones and federated shares', () => {
    const el = mount({
      project: {
        id: 'p1',
        name: 'Launch',
        key: 'LAU',
        tasksCount: 3,
        milestones: [{ id: 'm1', name: 'Beta', status: 'open' }],
        shares: [{ id: 's1', target: { kind: 'org', regionId: 'eu-west' }, access: 'read' }],
      },
    });
    expect(el.textContent).toContain('Launch');
    expect(el.textContent).toContain('Beta');
    expect(el.textContent).toContain('Federated');
  });
});
