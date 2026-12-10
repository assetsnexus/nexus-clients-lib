// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import WorkPerspectiveSwitcher from './WorkPerspectiveSwitcher.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkPerspectiveSwitcher as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkPerspectiveSwitcher (Vue 2)', () => {
  it('renders tabs and emits change', () => {
    const onChange = vi.fn();
    const vm = mount({ value: 'gantt', options: [{ id: 'gantt', label: 'Gantt' }, { id: 'kanban', label: 'Kanban' }] });
    vm.$on('change', onChange);
    expect(vm.$el.textContent).toContain('Gantt');
    vm.$el.querySelectorAll('button')[1].click();
    expect(onChange).toHaveBeenCalledWith('kanban');
    vm.$destroy();
  });
});
