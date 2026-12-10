// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import WorkRequestQueue from './WorkRequestQueue.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkRequestQueue, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkRequestQueue (Vue 3)', () => {
  it('renders requests and wires approve/reject', () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const el = mount({
      requests: [{ id: 'r1', kind: 'create_task', requesterLabel: 'Asset agent' }],
      onApprove,
      onReject,
    });
    expect(el.textContent).toContain('Asset agent');
    const buttons = el.querySelectorAll('button');
    buttons[0].click();
    buttons[1].click();
    expect(onApprove).toHaveBeenCalledWith('r1');
    expect(onReject).toHaveBeenCalledWith('r1');
  });

  it('shows the empty label', () => {
    const el = mount({ requests: [], emptyLabel: 'None' });
    expect(el.textContent).toContain('None');
  });
});
