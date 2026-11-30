import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NexusConnectGate, type NexusAuthGate } from './NexusConnectGate.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<{ container: HTMLElement; root: Root }> = [];

function mount(auth?: NexusAuthGate): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<NexusConnectGate auth={auth} />));
  mounted.push({ container, root });
  return container;
}

afterEach(() => {
  for (const { container, root } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  vi.restoreAllMocks();
});

describe('NexusConnectGate', () => {
  it('links a signed-in user to the settings page', () => {
    const el = mount({ linked: false, authenticated: true, settingsUrl: '/profile', loginUrl: '/login' });
    expect(el.textContent).toContain('Connect your Nexus account');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/profile');
  });

  it('links an anonymous user to the login page', () => {
    const el = mount({ linked: false, authenticated: false, settingsUrl: '/profile', loginUrl: '/login' });
    expect(el.textContent).toContain('Sign in with Nexus');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/login');
  });

  it('warns and shows generic info when the host provides no URL', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const el = mount({ linked: false, authenticated: true });
    expect(el.querySelector('a')).toBeNull();
    expect(el.textContent).toContain('Sign in with Nexus, or connect your Nexus account');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[nexus-chat]'));
  });
});
