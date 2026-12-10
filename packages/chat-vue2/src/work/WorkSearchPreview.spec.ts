// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import WorkSearchPreview from './WorkSearchPreview.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkSearchPreview as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkSearchPreview (Vue 2)', () => {
  it('renders results and emits select', () => {
    const onSelect = vi.fn();
    const vm = mount({
      results: [
        { id: 't1', kind: 'task', title: 'Fix pump', snippet: '…pump…' },
        { id: 'n1', kind: 'note', title: 'Idea' },
      ],
    });
    vm.$on('select', onSelect);
    expect(vm.$el.textContent).toContain('Fix pump');
    vm.$el.querySelectorAll('.nexus-work-search-preview__row')[0].click();
    expect(onSelect).toHaveBeenCalledWith('t1');
    vm.$destroy();
  });

  it('shows the preview empty label', () => {
    const vm = mount({ results: [], previewEmptyLabel: 'Pick one' });
    expect(vm.$el.textContent).toContain('Pick one');
    vm.$destroy();
  });
});
