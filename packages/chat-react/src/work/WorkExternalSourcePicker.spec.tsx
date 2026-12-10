import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkExternalSourcePicker } from './WorkExternalSourcePicker.js';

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

describe('WorkExternalSourcePicker', () => {
  it('renders sources and modes and emits a change', async () => {
    const onChange = vi.fn();
    const el = await mount(
      <WorkExternalSourcePicker
        sources={[{ providerId: 'app', slug: 'diynexus', label: 'DIY Nexus' }]}
        onChange={onChange}
      />,
    );
    expect(el.textContent).toContain('DIY Nexus');
    const modeSelect = el.querySelectorAll('select')[1] as HTMLSelectElement;
    await act(async () => {
      modeSelect.value = 'mirror';
      modeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'app', slug: 'diynexus', mode: 'mirror' }),
    );
  });
});
