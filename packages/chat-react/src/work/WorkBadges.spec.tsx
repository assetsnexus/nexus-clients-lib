import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  EditorRefBadge,
  FederationBadge,
  ProvenanceBadge,
  VisibilityPicker,
} from './WorkBadges.js';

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

describe('ProvenanceBadge', () => {
  it('renders a badge for AI content', async () => {
    const el = await mount(
      <ProvenanceBadge provenance={{ aiGenerated: true, autonomous: true, reviewState: 'unreviewed' }} />,
    );
    expect(el.textContent).toContain('AI · autonomous');
  });

  it('renders nothing for human content', async () => {
    const el = await mount(
      <ProvenanceBadge provenance={{ aiGenerated: false, autonomous: false, reviewState: 'unreviewed' }} />,
    );
    expect(el.textContent).toBe('');
  });
});

describe('EditorRefBadge', () => {
  it('renders the resolved label', async () => {
    const el = await mount(<EditorRefBadge editorRef={{ kind: 'agent', displayName: 'Selene' }} />);
    expect(el.textContent).toContain('Selene');
  });
});

describe('FederationBadge', () => {
  it('renders for a federated share and not a local one', async () => {
    const federated = await mount(
      <FederationBadge share={{ target: { kind: 'org', orgId: 'o1', regionId: 'eu-west' } }} />,
    );
    expect(federated.textContent).toContain('Federated');
    const local = await mount(<FederationBadge share={{ target: { kind: 'org', orgId: 'o1' } }} />);
    expect(local.textContent).toBe('');
  });
});

describe('VisibilityPicker', () => {
  it('renders the options and reports changes', async () => {
    const onChange = vi.fn();
    const el = await mount(<VisibilityPicker value="org_internal" onChange={onChange} />);
    const select = el.querySelector('select')!;
    expect(select.querySelectorAll('option').length).toBe(4);
    await act(async () => {
      select.value = 'public';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('public');
  });
});
