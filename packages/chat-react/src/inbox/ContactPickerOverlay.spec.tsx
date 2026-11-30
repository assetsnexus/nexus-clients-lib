import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ContactPickerOverlay, type ContactPickerOverlayProps } from './ContactPickerOverlay.js';

// The optional character-kit peer is not installed for this package's unit tests.
vi.mock('@nexus/character-kit/asset-cache', () => ({
  fetchCachedPictureObjectUrl: async () => null,
  shouldPersistAssetUrl: () => false,
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const noop = () => undefined;

function render(props: Record<string, unknown>): void {
  act(() => root.render(<ContactPickerOverlay {...(props as ContactPickerOverlayProps)} />));
}

function buttonByText(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

describe('ContactPickerOverlay permission warning', () => {
  it('offers a request-access action when the list is empty and permissions are denied', () => {
    const onRequest = vi.fn();
    render({
      open: true,
      mode: 'agent',
      contacts: [],
      permissionDenied: [{ command: 'anx.ai-agents.virtual-employees.list', message: 'denied' }],
      onRequestPermissions: onRequest,
      onClose: noop,
      onSelect: noop,
    });
    expect(container.textContent).toContain('needs permission to list agents');
    const button = buttonByText('Request access');
    expect(button).toBeTruthy();
    act(() => button!.click());
    expect(onRequest).toHaveBeenCalled();
  });

  it('shows the request result notice', () => {
    render({
      open: true,
      mode: 'agent',
      contacts: [],
      permissionDenied: [{ command: 'x', message: 'denied' }],
      onRequestPermissions: noop,
      permissionNotice: 'Request sent. Approve it in Nexus.',
      onClose: noop,
      onSelect: noop,
    });
    expect(container.textContent).toContain('Request sent. Approve it in Nexus.');
  });

  it('does not show the warning when contacts exist', () => {
    render({
      open: true,
      mode: 'agent',
      contacts: [{ id: 'a1', name: 'A Dryiad', type: 'agent' }],
      permissionDenied: [{ command: 'x', message: 'denied' }],
      onClose: noop,
      onSelect: noop,
    });
    expect(container.textContent).not.toContain('needs permission to list agents');
  });
});
