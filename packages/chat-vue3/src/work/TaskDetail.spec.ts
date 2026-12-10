// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import TaskDetail from './TaskDetail.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(TaskDetail, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

function setTextarea(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('TaskDetail (Vue 3)', () => {
  it('renders the task, badges, comments and history', () => {
    const el = mount({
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
    expect(el.textContent).toContain('Fix pump');
    expect(el.textContent).toContain('In progress');
    expect(el.textContent).toContain('AI-assisted');
    expect(el.textContent).toContain('On it');
    expect(el.textContent).toContain('created');
  });

  it('adds a comment', async () => {
    const onAddComment = vi.fn();
    const el = mount({ task: { id: 't1', title: 'T' }, onAddComment });
    const textarea = el.querySelector('textarea') as HTMLTextAreaElement;
    setTextarea(textarea, 'Looks good');
    await nextTick();
    const button = Array.from(el.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Comment',
    ) as HTMLButtonElement;
    button.click();
    expect(onAddComment).toHaveBeenCalledWith('Looks good');
  });
});
