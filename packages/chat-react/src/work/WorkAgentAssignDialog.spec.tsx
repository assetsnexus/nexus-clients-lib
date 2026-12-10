import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkAgentAssignDialog } from './WorkAgentAssignDialog.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Root[] = [];
const containers: HTMLElement[] = [];

async function mount(ui: React.ReactElement): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(ui);
  });
  mounted.push(root);
  containers.push(container);
  return container;
}

afterEach(() => {
  while (mounted.length) act(() => mounted.pop()!.unmount());
  while (containers.length) containers.pop()!.remove();
});

const baseProps = {
  open: true,
  targetKind: 'project' as const,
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
  onSubmit: vi.fn(),
  onClose: vi.fn(),
};

describe('WorkAgentAssignDialog', () => {
  it('renders nothing when closed', async () => {
    const el = await mount(<WorkAgentAssignDialog {...baseProps} open={false} />);
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('submits the selected assignment config', async () => {
    const onSubmit = vi.fn();
    const el = await mount(<WorkAgentAssignDialog {...baseProps} onSubmit={onSubmit} />);
    const selects = el.querySelectorAll('select');
    // Agent select defaults to the first agent.
    expect((selects[0] as HTMLSelectElement).value).toBe('ve1');

    const submit = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Assign')!;
    await act(async () => {
      submit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const draft = onSubmit.mock.calls[0][0];
    expect(draft).toMatchObject({
      targetKind: 'project',
      targetId: 'p1',
      aiEmployeeId: 've1',
      mode: 'assignment',
      rights: 'draft',
      threadTarget: { kind: 'default' },
      notifyChannel: 'default',
    });
  });

  it('disables submit when no agent is selected', async () => {
    const el = await mount(
      <WorkAgentAssignDialog {...baseProps} agents={[]} onSubmit={vi.fn()} />,
    );
    const submit = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Assign')!;
    expect((submit as HTMLButtonElement).disabled).toBe(true);
  });

  it('filters the conversation dropdown to visible threads', async () => {
    const el = await mount(
      <WorkAgentAssignDialog {...baseProps} visibleConversationIds={['c2']} onSubmit={vi.fn()} />,
    );
    // Switch the notify target to a specific conversation.
    const selects = el.querySelectorAll('select');
    const threadKind = selects[4] as HTMLSelectElement;
    await act(async () => {
      threadKind.value = 'conversation';
      threadKind.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const conversation = el.querySelectorAll('select')[5] as HTMLSelectElement;
    const options = Array.from(conversation.querySelectorAll('option')).map((o) => o.textContent);
    expect(options).toContain('Thread two');
    expect(options).not.toContain('Thread one');
  });

  it('uses a custom role when chosen', async () => {
    const onSubmit = vi.fn();
    const el = await mount(<WorkAgentAssignDialog {...baseProps} onSubmit={onSubmit} />);
    const roleSelect = el.querySelectorAll('select')[2] as HTMLSelectElement;
    await act(async () => {
      roleSelect.value = '__custom__';
      roleSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const customInput = el.querySelector('input[type="text"]') as HTMLInputElement;
    await act(async () => {
      // React tracks the input value; set it through the native setter so the
      // synthetic onChange fires.
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setValue.call(customInput, 'Release coordinator');
      customInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const submit = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Assign')!;
    await act(async () => {
      submit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onSubmit.mock.calls[0][0].role).toBe('Release coordinator');
  });
});
