// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import Vue from 'vue';
import WorkAgentRoleBadge from './WorkAgentRoleBadge.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkAgentRoleBadge as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkAgentRoleBadge (Vue 2)', () => {
  it('renders the role label and tone', () => {
    const vm = mount({ role: { role: 'scrum_master' } });
    expect(vm.$el.textContent).toContain('Scrum master');
    expect(vm.$el.className).toContain('nexus-work-role-badge--info');
    vm.$destroy();
  });

  it('prefers a custom role title', () => {
    const vm = mount({ role: { role: 'reviewer', customRole: { title: 'Release coordinator' } } });
    expect(vm.$el.textContent).toContain('Release coordinator');
    vm.$destroy();
  });
});
