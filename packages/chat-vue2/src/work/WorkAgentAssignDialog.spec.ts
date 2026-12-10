// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import WorkAgentAssignDialog from './WorkAgentAssignDialog.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkAgentAssignDialog as never);
  return new Ctor({ propsData: props }).$mount();
}

const baseProps = {
  open: true,
  targetKind: 'project',
  targetId: 'p1',
  agents: [
    { id: 've1', name: 'Selene' },
    { id: 've2', name: 'Rune' },
  ],
  roles: [{ id: 'project_manager', label: 'Project manager' }],
  threads: [
    { id: 'c1', title: 'Thread one' },
    { id: 'c2', title: 'Thread two' },
  ],
};

describe('WorkAgentAssignDialog (Vue 2)', () => {
  it('renders nothing when closed', () => {
    const vm = mount({ ...baseProps, open: false });
    // A v-if root that is false renders a comment node.
    expect(vm.$el.nodeType).toBe(8);
    vm.$destroy();
  });

  it('emits the selected assignment config', () => {
    const onSubmit = vi.fn();
    const vm = mount(baseProps);
    vm.$on('submit', onSubmit);
    const submit = Array.from(vm.$el.querySelectorAll('button')).find(
      (b: any) => (b.textContent || '').trim() === 'Assign',
    ) as HTMLButtonElement;
    submit.click();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      targetKind: 'project',
      targetId: 'p1',
      aiEmployeeId: 've1',
      mode: 'assignment',
      rights: 'draft',
      threadTarget: { kind: 'default' },
    });
    vm.$destroy();
  });

  it('disables submit when no agent is selected', () => {
    const vm = mount({ ...baseProps, agents: [] });
    const submit = Array.from(vm.$el.querySelectorAll('button')).find(
      (b: any) => (b.textContent || '').trim() === 'Assign',
    ) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    vm.$destroy();
  });
});
