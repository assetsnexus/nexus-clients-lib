// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import WorkBoard from './WorkBoard.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkBoard, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkBoard (Vue 3)', () => {
  it('renders columns and cards', () => {
    const el = mount({ tasks: [{ id: 'a', title: 'A', status: 'open' }, { id: 'b', title: 'B', status: 'done' }] });
    expect(el.querySelectorAll('.nexus-work-board__column').length).toBe(5);
    expect(el.textContent).toContain('A');
    expect(el.textContent).toContain('B');
  });

  it('calls onMove on drop', async () => {
    const onMove = vi.fn();
    const el = mount({ tasks: [{ id: 'a', title: 'A', status: 'open', revision: 2 }], onMove });
    const card = el.querySelector('.nexus-work-board__card')!;
    const doneColumn = el.querySelectorAll('.nexus-work-board__column')[3];
    card.dispatchEvent(new Event('dragstart', { bubbles: true }));
    await nextTick();
    doneColumn.dispatchEvent(new Event('drop', { bubbles: true }));
    await nextTick();
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toMatchObject({ taskId: 'a', status: 'done', expectedRevision: 2 });
  });
});
