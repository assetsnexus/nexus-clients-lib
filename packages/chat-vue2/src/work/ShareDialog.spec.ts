// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import ShareDialog from './ShareDialog.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(ShareDialog as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('ShareDialog (Vue 2)', () => {
  it('renders nothing when closed', () => {
    const vm = mount({ open: false, targetKind: 'task', targetId: 't1' });
    expect(vm.$el.nodeType).toBe(8);
    vm.$destroy();
  });

  it('emits the share config', async () => {
    const onSubmit = vi.fn();
    const vm = mount({ open: true, targetKind: 'task', targetId: 't1' });
    vm.$on('submit', onSubmit);
    vm.targetIdValue = 'org-1';
    await vm.$nextTick();
    const submit = Array.from(vm.$el.querySelectorAll('button')).find(
      (b: any) => (b.textContent || '').trim() === 'Share',
    ) as HTMLButtonElement;
    submit.click();
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        targetKind: 'task',
        targetId: 't1',
        target: { kind: 'org', id: 'org-1' },
        access: 'read',
        aiAccess: 'none',
      }),
    );
    vm.$destroy();
  });
});
