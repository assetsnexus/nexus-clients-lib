// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type App } from 'vue';
import WorkExternalBindingBadge from './WorkExternalBindingBadge.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkExternalBindingBadge, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkExternalBindingBadge (Vue 3)', () => {
  it('renders the source, mode and link', () => {
    const el = mount({ binding: { externalSource: { slug: 'diynexus' }, mode: 'mirror', externalUrl: 'https://x' } });
    expect(el.textContent).toContain('diynexus');
    expect(el.textContent).toContain('mirror');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('https://x');
  });

  it('renders nothing without a source', () => {
    const el = mount({ binding: null });
    expect(el.textContent).toBe('');
  });
});
