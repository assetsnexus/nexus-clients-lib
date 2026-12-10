// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type App } from 'vue';
import WorkAgentAssignDialog from './WorkAgentAssignDialog.vue';

const apps: App[] = [];
const hosts: HTMLElement[] = [];

function mount(props: Record<string, unknown>): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(WorkAgentAssignDialog, props);
  app.mount(host);
  apps.push(app);
  hosts.push(host);
  return host;
}

afterEach(() => {
  while (apps.length) apps.pop()!.unmount();
  while (hosts.length) hosts.pop()!.remove();
});

const baseProps = {
  open: true,
  targetKind: 'project',
  targetId: 'p1',
  agents: [
    { id: 've1', name: 'Selene' },
    { id: 've2', name: 'Rune' },
  ],
  roles: [{ id: 'project_manager', label: 'Project manager' }],
  threads: [
    { id: 'c1', title: 'Thread one' },
    { id: 'c2', title: 'Thread two' },
  ],
};

describe('WorkAgentAssignDialog (Vue 3)', () => {
  it('renders nothing when closed', () => {
    const el = mount({ ...baseProps, open: false });
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('emits the selected assignment config', () => {
    const onSubmit = vi.fn();
    const el = mount({ ...baseProps, onSubmit });
    const submit = Array.from(el.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Assign',
    ) as HTMLButtonElement;
    submit.click();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      targetKind: 'project',
      targetId: 'p1',
      aiEmployeeId: 've1',
      mode: 'assignment',
      rights: 'draft',
      threadTarget: { kind: 'default' },
    });
  });

  it('disables submit when no agent is selected', () => {
    const el = mount({ ...baseProps, agents: [] });
    const submit = Array.from(el.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Assign',
    ) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
  });
});
