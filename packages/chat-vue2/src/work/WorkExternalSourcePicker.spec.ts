// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import WorkExternalSourcePicker from './WorkExternalSourcePicker.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkExternalSourcePicker as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkExternalSourcePicker (Vue 2)', () => {
  it('renders sources and modes and emits a change', async () => {
    const onChange = vi.fn();
    const vm = mount({ sources: [{ providerId: 'app', slug: 'diynexus', label: 'DIY Nexus' }], onChange });
    expect(vm.$el.textContent).toContain('DIY Nexus');
    const modeSelect = vm.$el.querySelectorAll('select')[1] as HTMLSelectElement;
    modeSelect.value = 'mirror';
    modeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await vm.$nextTick();
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'app', slug: 'diynexus', mode: 'mirror' }),
    );
    vm.$destroy();
  });
});
