// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import Vue from 'vue';
import TaskDetail from './TaskDetail.vue';

function mount(props: Record<string, unknown>): any {
  const Ctor = Vue.extend(TaskDetail as never);
  return new Ctor({ propsData: props }).$mount();
}

describe('TaskDetail (Vue 2)', () => {
  it('renders the task, badges, comments and history', () => {
    const vm = mount({
      task: {
        id: 't1',
        title: 'Fix pump',
        status: 'in_progress',
        priority: 'high',
        provenance: { aiGenerated: true, autonomous: false, reviewState: 'unreviewed' },
      },
      comments: [{ id: 'c1', body: 'On it', authorLabel: 'Selene' }],
      history: [{ id: 'e1', action: 'created', editorRef: { kind: 'agent', displayName: 'Selene' } }],
    });
    expect(vm.$el.textContent).toContain('Fix pump');
    expect(vm.$el.textContent).toContain('In progress');
    expect(vm.$el.textContent).toContain('AI-assisted');
    expect(vm.$el.textContent).toContain('On it');
    expect(vm.$el.textContent).toContain('created');
    vm.$destroy();
  });

  it('adds a comment', async () => {
    const onAddComment = vi.fn();
    const vm = mount({ task: { id: 't1', title: 'T' }, onAddComment });
    vm.draft = 'Looks good';
    await vm.$nextTick();
    const button = Array.from(vm.$el.querySelectorAll('button')).find(
      (b: any) => (b.textContent || '').trim() === 'Comment',
    ) as HTMLButtonElement;
    button.click();
    expect(onAddComment).toHaveBeenCalledWith('Looks good');
    vm.$destroy();
  });
});
