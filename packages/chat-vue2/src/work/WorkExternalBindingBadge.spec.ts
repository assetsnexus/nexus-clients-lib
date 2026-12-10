// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import Vue from 'vue';
import WorkExternalBindingBadge from './WorkExternalBindingBadge.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkExternalBindingBadge as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkExternalBindingBadge (Vue 2)', () => {
  it('renders the source, mode and link', () => {
    const vm = mount({ binding: { externalSource: { slug: 'diynexus' }, mode: 'mirror', externalUrl: 'https://x' } });
    expect(vm.$el.textContent).toContain('diynexus');
    expect(vm.$el.textContent).toContain('mirror');
    expect(vm.$el.querySelector('a').getAttribute('href')).toBe('https://x');
    vm.$destroy();
  });

  it('renders nothing without a source', () => {
    const vm = mount({ binding: null });
    expect(vm.$el.textContent).toBe('');
    vm.$destroy();
  });
});
