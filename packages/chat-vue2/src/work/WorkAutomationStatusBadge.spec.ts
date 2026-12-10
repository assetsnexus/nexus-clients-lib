// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import Vue from 'vue';
import WorkAutomationStatusBadge from './WorkAutomationStatusBadge.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(WorkAutomationStatusBadge as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('WorkAutomationStatusBadge (Vue 2)', () => {
  it('renders active, paused and archived', () => {
    const active = mount({ automation: { status: 'active' } });
    expect(active.$el.textContent).toContain('Active');
    expect(active.$el.className).toContain('nexus-work-automation-badge--success');
    active.$destroy();

    const paused = mount({ automation: { paused: true } });
    expect(paused.$el.textContent).toContain('Paused');
    expect(paused.$el.className).toContain('nexus-work-automation-badge--warning');
    paused.$destroy();

    const archived = mount({ automation: { status: 'archived' } });
    expect(archived.$el.textContent).toContain('Archived');
    archived.$destroy();
  });
});
