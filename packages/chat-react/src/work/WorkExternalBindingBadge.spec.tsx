import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkExternalBindingBadge } from './WorkExternalBindingBadge.js';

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

describe('WorkExternalBindingBadge', () => {
  it('renders the source, mode and link', async () => {
    const el = await mount(
      <WorkExternalBindingBadge
        binding={{ externalSource: { slug: 'diynexus' }, mode: 'mirror', externalUrl: 'https://x' }}
      />,
    );
    expect(el.textContent).toContain('diynexus');
    expect(el.textContent).toContain('mirror');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('https://x');
  });

  it('renders nothing without a source', async () => {
    const el = await mount(<WorkExternalBindingBadge binding={null} />);
    expect(el.textContent).toBe('');
  });
});
