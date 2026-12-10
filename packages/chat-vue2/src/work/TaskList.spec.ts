// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import TaskList from './TaskList.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(TaskList as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('TaskList (Vue 2)', () => {
  it('renders rows and opens a task', () => {
    const onOpen = vi.fn();
    const vm = mount({ tasks: [{ id: 't1', title: 'Follow up', status: 'in_progress', priority: 'high' }], onOpen });
    expect(vm.$el.textContent).toContain('Follow up');
    expect(vm.$el.textContent).toContain('In progress');
    vm.$el.querySelector('.nexus-work-task-list__row').click();
    expect(onOpen).toHaveBeenCalledWith('t1');
    vm.$destroy();
  });

  it('shows the empty label', () => {
    const vm = mount({ tasks: [], emptyLabel: 'Nothing' });
    expect(vm.$el.textContent).toContain('Nothing');
    vm.$destroy();
  });
});
