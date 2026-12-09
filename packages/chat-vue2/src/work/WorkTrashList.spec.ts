// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import WorkTrashList from './WorkTrashList.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkTrashList as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkTrashList (Vue 2)', () => {
  it('renders only deleted rows with restore/purge for an admin', () => {
    const onRestore = vi.fn();
    const onPurge = vi.fn();
    const vm = mount({
      rows: [
        { id: 'a', title: 'A', deletedAt: new Date(), createdByUserId: 'u1' },
        { id: 'b', title: 'B' },
      ],
      actor: { userId: 'admin', orgId: 'o1', isOrgAdmin: true },
      orgName: 'Acme',
      onRestore,
      onPurge,
    });
    expect(vm.$el.textContent).toContain('A');
    expect(vm.$el.textContent).not.toContain('B');
    expect(vm.$el.textContent).toContain('Acme');
    expect(vm.$el.querySelectorAll('button').length).toBe(2);
    vm.$el.querySelectorAll('button')[0].click();
    expect(onRestore).toHaveBeenCalledWith('a');
    vm.$destroy();
  });

  it('shows the empty label when there is no trash', () => {
    const vm = mount({
      rows: [{ id: 'a', title: 'A' }],
      actor: { userId: 'u1' },
      emptyLabel: 'Nothing here',
    });
    expect(vm.$el.textContent).toContain('Nothing here');
    vm.$destroy();
  });
});
