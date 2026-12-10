// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import Vue from 'vue';
import ProjectDetail from './ProjectDetail.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(ProjectDetail as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('ProjectDetail (Vue 2)', () => {
  it('renders milestones and federated shares', () => {
    const vm = mount({
      project: {
        id: 'p1',
        name: 'Launch',
        key: 'LAU',
        tasksCount: 3,
        milestones: [{ id: 'm1', name: 'Beta', status: 'open' }],
        shares: [{ id: 's1', target: { kind: 'org', regionId: 'eu-west' }, access: 'read' }],
      },
    });
    expect(vm.$el.textContent).toContain('Launch');
    expect(vm.$el.textContent).toContain('Beta');
    expect(vm.$el.textContent).toContain('Federated');
    vm.$destroy();
  });
});
