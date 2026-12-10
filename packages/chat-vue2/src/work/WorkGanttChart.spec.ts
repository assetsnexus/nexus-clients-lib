// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import Vue from 'vue';
import WorkGanttChart from './WorkGanttChart.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkGanttChart as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkGanttChart (Vue 2)', () => {
  it('renders planned/actual/baseline bars and milestones', () => {
    const vm = mount({
      tasks: [
        { id: 't1', title: 'A', startDate: '2026-01-01', dueDate: '2026-01-10', createdAt: '2026-01-02', completedAt: '2026-01-12' },
      ],
      baseline: { entries: [{ taskId: 't1', startDate: '2026-01-01', dueDate: '2026-01-08' }] },
      milestones: [{ id: 'm1', name: 'Beta', dueDate: '2026-01-05' }],
    });
    expect(vm.$el.querySelector('.nexus-work-gantt__planned')).not.toBeNull();
    expect(vm.$el.querySelector('.nexus-work-gantt__actual')).not.toBeNull();
    expect(vm.$el.querySelector('.nexus-work-gantt__baseline')).not.toBeNull();
    expect(vm.$el.querySelector('.nexus-work-gantt__milestone')).not.toBeNull();
    expect(vm.$el.textContent).toContain('A');
    vm.$destroy();
  });

  it('shows the empty label', () => {
    const vm = mount({ tasks: [], emptyLabel: 'Nothing' });
    expect(vm.$el.textContent).toContain('Nothing');
    vm.$destroy();
  });
});
