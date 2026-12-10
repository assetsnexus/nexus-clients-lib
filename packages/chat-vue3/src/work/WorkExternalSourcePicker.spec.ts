// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import WorkExternalSourcePicker from './WorkExternalSourcePicker.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkExternalSourcePicker, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkExternalSourcePicker (Vue 3)', () => {
  it('renders sources and modes and emits a change', async () => {
    const onChange = vi.fn();
    const el = mount({ sources: [{ providerId: 'app', slug: 'diynexus', label: 'DIY Nexus' }], onChange });
    expect(el.textContent).toContain('DIY Nexus');
    const modeSelect = el.querySelectorAll('select')[1] as HTMLSelectElement;
    modeSelect.value = 'mirror';
    modeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'app', slug: 'diynexus', mode: 'mirror' }),
    );
  });
});
