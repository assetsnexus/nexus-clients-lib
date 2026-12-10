// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import ShareDialog from './ShareDialog.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];
function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(ShareDialog, props);
  app.mount(host);
  apps.push(app); hosts.push(host);
  return host;
}
afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('ShareDialog (Vue 3)', () => {
  it('renders nothing when closed', () => {
    const el = mount({ open: false, targetKind: 'task', targetId: 't1' });
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('emits the share config', async () => {
    const onSubmit = vi.fn();
    const el = mount({ open: true, targetKind: 'task', targetId: 't1', onSubmit });
    const input = el.querySelector('input[type="text"]') as HTMLInputElement;
    setInput(input, 'org-1');
    await nextTick();
    const submit = Array.from(el.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Share',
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
  });
});
