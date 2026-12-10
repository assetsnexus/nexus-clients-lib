// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import WorkPhaseBoard from './WorkPhaseBoard.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkPhaseBoard, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkPhaseBoard (Vue 3)', () => {
  it('renders phase columns plus an unassigned bucket', () => {
    const el = mount({
      phases: [{ id: 'p1', name: 'Phase 1', order: 'a' }, { id: 'p2', name: 'Phase 2', order: 'b' }],
      tasks: [
        { id: 't1', title: 'A', phaseId: 'p1' },
        { id: 't2', title: 'B', phaseId: 'p2' },
        { id: 't3', title: 'C', phaseId: null },
      ],
    });
    expect(el.querySelectorAll('.nexus-work-phase-board__column').length).toBe(3);
    expect(el.textContent).toContain('Phase 1');
    expect(el.textContent).toContain('Unassigned');
  });

  it('calls onMove with the target phase on drop', async () => {
    const onMove = vi.fn();
    const el = mount({
      phases: [{ id: 'p1', name: 'Phase 1', order: 'a' }, { id: 'p2', name: 'Phase 2', order: 'b' }],
      tasks: [{ id: 't1', title: 'A', phaseId: 'p1', revision: 3 }],
      onMove,
    });
    const card = el.querySelector('.nexus-work-phase-board__card')!;
    const p2Column = el.querySelectorAll('.nexus-work-phase-board__column')[1];
    card.dispatchEvent(new Event('dragstart', { bubbles: true }));
    await nextTick();
    p2Column.dispatchEvent(new Event('drop', { bubbles: true }));
    await nextTick();
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toMatchObject({ taskId: 't1', phaseId: 'p2', expectedRevision: 3 });
  });
});
