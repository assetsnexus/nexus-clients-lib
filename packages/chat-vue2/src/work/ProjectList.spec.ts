// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import ProjectList from './ProjectList.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(ProjectList as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('ProjectList (Vue 2)', () => {
  it('renders rows and opens a project', () => {
    const onOpen = vi.fn();
    const vm = mount({ projects: [{ id: 'p1', name: 'Launch', key: 'LAU', tasksCount: 3 }], onOpen });
    expect(vm.$el.textContent).toContain('Launch');
    expect(vm.$el.textContent).toContain('3 tasks');
    vm.$el.querySelector('.nexus-work-project-list__row').click();
    expect(onOpen).toHaveBeenCalledWith('p1');
    vm.$destroy();
  });
});
