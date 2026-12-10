// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import DraftReviewQueue from './DraftReviewQueue.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(DraftReviewQueue as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('DraftReviewQueue (Vue 2)', () => {
  it('renders only review_pending drafts and wires approve', () => {
    const onApprove = vi.fn();
    const vm = mount({
      drafts: [
        { id: 'a', targetKind: 'task', status: 'draft' },
        { id: 'b', targetKind: 'task', status: 'review_pending', authorLabel: 'Selene' },
      ],
      onApprove,
    });
    expect(vm.$el.textContent).toContain('Selene');
    expect(vm.$el.querySelectorAll('button').length).toBe(1);
    vm.$el.querySelector('button').click();
    expect(onApprove).toHaveBeenCalledWith('b');
    vm.$destroy();
  });

  it('shows the empty label', () => {
    const vm = mount({ drafts: [], emptyLabel: 'Nothing' });
    expect(vm.$el.textContent).toContain('Nothing');
    vm.$destroy();
  });
});
