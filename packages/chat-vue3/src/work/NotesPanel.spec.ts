// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import NotesPanel from './NotesPanel.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(NotesPanel, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('NotesPanel (Vue 3)', () => {
  it('renders annotations and mines a fresh note', () => {
    const onMine = vi.fn();
    const el = mount({
      notes: [
        { id: 'n1', title: 'Idea', noteType: 'knowledge', lifecycle: 'fresh', priority: 'high', tags: ['x'], agentFacing: true },
        { id: 'n2', title: 'Done', lifecycle: 'mined' },
      ],
      onMine,
    });
    expect(el.textContent).toContain('knowledge');
    expect(el.textContent).toContain('agent-facing');
    expect(el.textContent).toContain('x');
    expect(el.querySelectorAll('button').length).toBe(1);
    (el.querySelector('button') as HTMLElement).click();
    expect(onMine).toHaveBeenCalledWith('n1');
  });

  it('shows the empty label', () => {
    const el = mount({ notes: [], emptyLabel: 'None' });
    expect(el.textContent).toContain('None');
  });
});
