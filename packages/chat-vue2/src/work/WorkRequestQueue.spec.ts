// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import WorkRequestQueue from './WorkRequestQueue.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkRequestQueue as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkRequestQueue (Vue 2)', () => {
  it('renders requests and wires approve/reject', () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const vm = mount({
      requests: [{ id: 'r1', kind: 'create_task', requesterLabel: 'Asset agent' }],
      onApprove,
      onReject,
    });
    expect(vm.$el.textContent).toContain('Asset agent');
    const buttons = vm.$el.querySelectorAll('button');
    buttons[0].click();
    buttons[1].click();
    expect(onApprove).toHaveBeenCalledWith('r1');
    expect(onReject).toHaveBeenCalledWith('r1');
    vm.$destroy();
  });

  it('shows the empty label', () => {
    const vm = mount({ requests: [], emptyLabel: 'None' });
    expect(vm.$el.textContent).toContain('None');
    vm.$destroy();
  });
});
