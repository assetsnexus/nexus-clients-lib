// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import NotesPanel from './NotesPanel.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(NotesPanel as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('NotesPanel (Vue 2)', () => {
  it('renders annotations and mines a fresh note', () => {
    const onMine = vi.fn();
    const vm = mount({
      notes: [
        { id: 'n1', title: 'Idea', noteType: 'knowledge', lifecycle: 'fresh', priority: 'high', tags: ['x'], agentFacing: true },
        { id: 'n2', title: 'Done', lifecycle: 'mined' },
      ],
      onMine,
    });
    expect(vm.$el.textContent).toContain('knowledge');
    expect(vm.$el.textContent).toContain('agent-facing');
    expect(vm.$el.textContent).toContain('x');
    expect(vm.$el.querySelectorAll('button').length).toBe(1);
    vm.$el.querySelector('button').click();
    expect(onMine).toHaveBeenCalledWith('n1');
    vm.$destroy();
  });

  it('shows the empty label', () => {
    const vm = mount({ notes: [], emptyLabel: 'None' });
    expect(vm.$el.textContent).toContain('None');
    vm.$destroy();
  });
});
