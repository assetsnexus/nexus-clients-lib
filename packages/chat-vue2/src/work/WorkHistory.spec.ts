// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import Vue from 'vue';
import WorkHistory from './WorkHistory.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkHistory as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkHistory (Vue 2)', () => {
  it('renders events with the resolved editor label', () => {
    const vm = mount({
      events: [{ id: 'e1', action: 'status_changed', editorRef: { kind: 'agent', displayName: 'Selene' } }],
    });
    expect(vm.$el.textContent).toContain('status_changed');
    expect(vm.$el.textContent).toContain('Selene');
    vm.$destroy();
  });

  it('shows the empty label', () => {
    const vm = mount({ events: [], emptyLabel: 'None' });
    expect(vm.$el.textContent).toContain('None');
    vm.$destroy();
  });
});
