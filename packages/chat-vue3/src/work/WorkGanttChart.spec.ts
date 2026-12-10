// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type App } from 'vue';
import WorkGanttChart from './WorkGanttChart.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkGanttChart, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

describe('WorkGanttChart (Vue 3)', () => {
  it('renders planned/actual/baseline bars and milestones', () => {
    const el = mount({
      tasks: [
        { id: 't1', title: 'A', startDate: '2026-01-01', dueDate: '2026-01-10', createdAt: '2026-01-02', completedAt: '2026-01-12' },
      ],
      baseline: { entries: [{ taskId: 't1', startDate: '2026-01-01', dueDate: '2026-01-08' }] },
      milestones: [{ id: 'm1', name: 'Beta', dueDate: '2026-01-05' }],
    });
    expect(el.querySelector('.nexus-work-gantt__planned')).not.toBeNull();
    expect(el.querySelector('.nexus-work-gantt__actual')).not.toBeNull();
    expect(el.querySelector('.nexus-work-gantt__baseline')).not.toBeNull();
    expect(el.querySelector('.nexus-work-gantt__milestone')).not.toBeNull();
    expect(el.textContent).toContain('A');
  });

  it('shows the empty label', () => {
    const el = mount({ tasks: [], emptyLabel: 'Nothing' });
    expect(el.textContent).toContain('Nothing');
  });
});
