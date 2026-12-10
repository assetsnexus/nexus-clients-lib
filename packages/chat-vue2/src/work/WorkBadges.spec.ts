// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import Vue from 'vue';
import ProvenanceBadge from './ProvenanceBadge.vue';
import FederationBadge from './FederationBadge.vue';

function mount(Component: unknown, props: Record<string, unknown>): any {
  const Ctor = Vue.extend(Component as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('work badges (Vue 2)', () => {
  it('renders a provenance badge for AI content', () => {
    const vm = mount(ProvenanceBadge, {
      provenance: { aiGenerated: true, autonomous: true, reviewState: 'unreviewed' },
    });
    expect(vm.$el.textContent).toContain('AI · autonomous');
    vm.$destroy();
  });

  it('renders nothing for human content', () => {
    const vm = mount(ProvenanceBadge, {
      provenance: { aiGenerated: false, autonomous: false, reviewState: 'unreviewed' },
    });
    expect(vm.$el.textContent).toBe('');
    vm.$destroy();
  });

  it('renders a federation badge only for federated shares', () => {
    const fed = mount(FederationBadge, { share: { target: { kind: 'org', orgId: 'o1', regionId: 'eu-west' } } });
    expect(fed.$el.textContent).toContain('Federated');
    fed.$destroy();
    const local = mount(FederationBadge, { share: { target: { kind: 'org', orgId: 'o1' } } });
    expect(local.$el.textContent).toBe('');
    local.$destroy();
  });
});
