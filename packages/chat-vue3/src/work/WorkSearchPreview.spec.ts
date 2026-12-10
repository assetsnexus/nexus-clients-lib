// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import WorkSearchPreview from './WorkSearchPreview.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkSearchPreview, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkSearchPreview (Vue 3)', () => {
  it('renders results and emits select', () => {
    const onSelect = vi.fn();
    const el = mount({
      results: [
        { id: 't1', kind: 'task', title: 'Fix pump', snippet: '…pump…' },
        { id: 'n1', kind: 'note', title: 'Idea' },
      ],
      onSelect,
    });
    expect(el.textContent).toContain('Fix pump');
    (el.querySelectorAll('.nexus-work-search-preview__row')[0] as HTMLElement).click();
    expect(onSelect).toHaveBeenCalledWith('t1');
  });

  it('shows the preview empty label', () => {
    const el = mount({ results: [], previewEmptyLabel: 'Pick one' });
    expect(el.textContent).toContain('Pick one');
  });
});
