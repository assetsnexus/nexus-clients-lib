import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TaskDetail } from './TaskDetail.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mounted: Root[] = [];
const containers: HTMLElement[] = [];
async function mount(ui: React.ReactElement): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(ui); });
  mounted.push(root); containers.push(container);
  return container;
}
afterEach(() => {
  while (mounted.length) act(() => mounted.pop()!.unmount());
  while (containers.length) containers.pop()!.remove();
});

function setTextarea(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('TaskDetail', () => {
  it('renders the task, badges, comments and history', async () => {
    const el = await mount(
      <TaskDetail
        task={{
          id: 't1',
          title: 'Fix pump',
          status: 'in_progress',
          priority: 'high',
          provenance: { aiGenerated: true, autonomous: false, reviewState: 'unreviewed' },
        }}
        comments={[{ id: 'c1', body: 'On it', authorLabel: 'Selene' }]}
        history={[{ id: 'e1', action: 'created', editorRef: { kind: 'agent', displayName: 'Selene' } }]}
      />,
    );
    expect(el.textContent).toContain('Fix pump');
    expect(el.textContent).toContain('In progress');
    expect(el.textContent).toContain('AI-assisted');
    expect(el.textContent).toContain('On it');
    expect(el.textContent).toContain('created');
  });

  it('adds a comment', async () => {
    const onAddComment = vi.fn();
    const el = await mount(<TaskDetail task={{ id: 't1', title: 'T' }} onAddComment={onAddComment} />);
    const textarea = el.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => { setTextarea(textarea, 'Looks good'); });
    const button = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Comment')!;
    await act(async () => { button.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onAddComment).toHaveBeenCalledWith('Looks good');
  });
});
