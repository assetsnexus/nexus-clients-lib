// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import DraftReviewQueue from './DraftReviewQueue.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(DraftReviewQueue, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('DraftReviewQueue (Vue 3)', () => {
  it('renders only review_pending drafts and wires approve', () => {
    const onApprove = vi.fn();
    const el = mount({
      drafts: [
        { id: 'a', targetKind: 'task', status: 'draft' },
        { id: 'b', targetKind: 'task', status: 'review_pending', authorLabel: 'Selene' },
      ],
      onApprove,
    });
    expect(el.textContent).toContain('Selene');
    expect(el.querySelectorAll('button').length).toBe(1);
    el.querySelector('button')!.click();
    expect(onApprove).toHaveBeenCalledWith('b');
  });

  it('shows the empty label', () => {
    const el = mount({ drafts: [], emptyLabel: 'Nothing' });
    expect(el.textContent).toContain('Nothing');
  });
});
