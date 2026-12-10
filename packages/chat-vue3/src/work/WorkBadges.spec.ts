// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type App } from 'vue';
import ProvenanceBadge from './ProvenanceBadge.vue';
import FederationBadge from './FederationBadge.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];

function mount(Component: unknown, props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(Component as never, props);
  app.mount(host);
  apps.push(app);
  hosts.push(host);
  return host;
}

afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('work badges (Vue 3)', () => {
  it('renders a provenance badge for AI content', () => {
    const el = mount(ProvenanceBadge, {
      provenance: { aiGenerated: true, autonomous: true, reviewState: 'unreviewed' },
    });
    expect(el.textContent).toContain('AI · autonomous');
  });

  it('renders nothing for human content', () => {
    const el = mount(ProvenanceBadge, {
      provenance: { aiGenerated: false, autonomous: false, reviewState: 'unreviewed' },
    });
    expect(el.textContent).toBe('');
  });

  it('renders a federation badge only for federated shares', () => {
    const fed = mount(FederationBadge, { share: { target: { kind: 'org', orgId: 'o1', regionId: 'eu-west' } } });
    expect(fed.textContent).toContain('Federated');
    const local = mount(FederationBadge, { share: { target: { kind: 'org', orgId: 'o1' } } });
    expect(local.textContent).toBe('');
  });
});
