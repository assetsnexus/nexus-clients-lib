// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import WorkPhaseBoard from './WorkPhaseBoard.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkPhaseBoard as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkPhaseBoard (Vue 2)', () => {
  it('renders phase columns plus an unassigned bucket', () => {
    const vm = mount({
      phases: [{ id: 'p1', name: 'Phase 1', order: 'a' }, { id: 'p2', name: 'Phase 2', order: 'b' }],
      tasks: [
        { id: 't1', title: 'A', phaseId: 'p1' },
        { id: 't2', title: 'B', phaseId: 'p2' },
        { id: 't3', title: 'C', phaseId: null },
      ],
    });
    expect(vm.$el.querySelectorAll('.nexus-work-phase-board__column').length).toBe(3);
    expect(vm.$el.textContent).toContain('Phase 1');
    expect(vm.$el.textContent).toContain('Unassigned');
    vm.$destroy();
  });

  it('calls onMove with the target phase on drop', () => {
    const onMove = vi.fn();
    const vm = mount({
      phases: [{ id: 'p1', name: 'Phase 1', order: 'a' }, { id: 'p2', name: 'Phase 2', order: 'b' }],
      tasks: [{ id: 't1', title: 'A', phaseId: 'p1', revision: 3 }],
      onMove,
    });
    vm.dragging = { id: 't1', title: 'A', phaseId: 'p1', revision: 3 };
    vm.drop('p2');
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toMatchObject({ taskId: 't1', phaseId: 'p2', expectedRevision: 3 });
    vm.$destroy();
  });
});
