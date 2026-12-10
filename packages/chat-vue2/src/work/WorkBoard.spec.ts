// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import WorkBoard from './WorkBoard.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkBoard as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkBoard (Vue 2)', () => {
  it('renders columns and cards', () => {
    const vm = mount({ tasks: [{ id: 'a', title: 'A', status: 'open' }, { id: 'b', title: 'B', status: 'done' }] });
    expect(vm.$el.querySelectorAll('.nexus-work-board__column').length).toBe(5);
    expect(vm.$el.textContent).toContain('A');
    expect(vm.$el.textContent).toContain('B');
    vm.$destroy();
  });

  it('calls onMove on drop', () => {
    const onMove = vi.fn();
    const vm = mount({ tasks: [{ id: 'a', title: 'A', status: 'open', revision: 2 }], onMove });
    vm.dragging = { id: 'a', title: 'A', status: 'open', revision: 2 };
    vm.drop('done');
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toMatchObject({ taskId: 'a', status: 'done', expectedRevision: 2 });
    vm.$destroy();
  });
});
