import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ShareDialog } from './ShareDialog.js';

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

function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('ShareDialog', () => {
  it('renders nothing when closed', async () => {
    const el = await mount(
      <ShareDialog open={false} targetKind="task" targetId="t1" onSubmit={vi.fn()} onClose={vi.fn()} />,
    );
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('submits the share config', async () => {
    const onSubmit = vi.fn();
    const el = await mount(
      <ShareDialog open targetKind="task" targetId="t1" onSubmit={onSubmit} onClose={vi.fn()} />,
    );
    const input = el.querySelector('input[type="text"]') as HTMLInputElement;
    await act(async () => { setInput(input, 'org-1'); });
    const submit = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Share')!;
    await act(async () => { submit.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        targetKind: 'task',
        targetId: 't1',
        target: { kind: 'org', id: 'org-1' },
        access: 'read',
        aiAccess: 'none',
      }),
    );
  });

  it('disables submit without a target id', async () => {
    const el = await mount(
      <ShareDialog open targetKind="task" targetId="t1" onSubmit={vi.fn()} onClose={vi.fn()} />,
    );
    const submit = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Share')!;
    expect((submit as HTMLButtonElement).disabled).toBe(true);
  });
});
