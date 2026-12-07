import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NexusChatWidgetShell, readChatShellState, type NexusChatWidgetShellProps } from './NexusChatWidgetShell.js';

// The shell's own behaviour is under test; the chat surface is not.
vi.mock('./NexusChatApp.js', () => ({ NexusChatApp: () => null }));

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
  localStorage.clear();
  document.documentElement.style.removeProperty('--nexus-chat-dock-width');
});

function render(props: Partial<NexusChatWidgetShellProps>): void {
  act(() => root.render(<NexusChatWidgetShell {...props} />));
}

describe('NexusChatWidgetShell', () => {
  it('toggles open from the FAB when uncontrolled', () => {
    render({ defaultMode: 'floating' });
    expect(container.querySelector('.nexus-chat-widget-shell__panel')).toBeNull();
    const fab = container.querySelector('.nexus-chat-widget-shell__fab') as HTMLButtonElement;
    act(() => fab.click());
    expect(container.querySelector('.nexus-chat-widget-shell__panel')).not.toBeNull();
  });

  it('hides the FAB when the host renders its own trigger', () => {
    render({ open: true, showFab: false });
    expect(container.querySelector('.nexus-chat-widget-shell__fab')).toBeNull();
    expect(container.querySelector('.nexus-chat-widget-shell__panel')).not.toBeNull();
  });

  it('docks to the side and narrows the page target, then restores it on float', () => {
    const target = document.createElement('main');
    target.style.paddingRight = '10px';
    document.body.appendChild(target);

    render({ open: true, defaultMode: 'docked', dockTargetSelector: 'main', defaultDockWidth: 400 });

    const panel = container.querySelector('.nexus-chat-widget-shell__panel');
    expect(panel?.className).toContain('nexus-chat-widget-shell__panel--docked');
    expect(target.style.paddingRight).toBe('400px');
    expect(document.documentElement.style.getPropertyValue('--nexus-chat-dock-width')).toBe('400px');

    // The pin button floats the chat and restores the page padding.
    const pin = container.querySelector('.nexus-chat-widget-shell__bar button') as HTMLButtonElement;
    act(() => pin.click());
    expect(target.style.paddingRight).toBe('10px');
    expect(document.documentElement.style.getPropertyValue('--nexus-chat-dock-width')).toBe('');

    target.remove();
  });

  it('normalises the legacy split mode to docked', () => {
    render({ open: true, defaultMode: 'split' });
    const panel = container.querySelector('.nexus-chat-widget-shell__panel');
    expect(panel?.className).toContain('nexus-chat-widget-shell__panel--docked');
  });

  it('applies the active theme to the shell chrome', () => {
    render({ open: true, theme: { colorSurface: '#f7faf7', colorBorder: '#dbe5dd' } });
    const root = container.querySelector('.nexus-chat-widget-shell') as HTMLElement;
    expect(root.style.getPropertyValue('--nx-chat-surface')).toBe('#f7faf7');
    expect(root.style.getPropertyValue('--nx-chat-border')).toBe('#dbe5dd');
  });

  it('restores the open state across remounts', () => {
    render({ defaultMode: 'floating' });
    const fab = container.querySelector('.nexus-chat-widget-shell__fab') as HTMLButtonElement;
    act(() => fab.click());
    expect(container.querySelector('.nexus-chat-widget-shell__panel')).not.toBeNull();

    // Simulate a reload: unmount and mount a fresh shell on the same storage key.
    act(() => root.unmount());
    root = createRoot(container);
    render({ defaultMode: 'floating' });
    expect(container.querySelector('.nexus-chat-widget-shell__panel')).not.toBeNull();
  });

  it('readChatShellState exposes the persisted open flag', () => {
    render({ defaultMode: 'floating', storageKey: 'test-shell' });
    const fab = container.querySelector('.nexus-chat-widget-shell__fab') as HTMLButtonElement;
    act(() => fab.click());
    expect(readChatShellState('test-shell').open).toBe(true);
  });

  it('does not persist the open flag when persistOpen is false', () => {
    render({ defaultMode: 'floating', storageKey: 'test-shell-2', persistOpen: false });
    const fab = container.querySelector('.nexus-chat-widget-shell__fab') as HTMLButtonElement;
    act(() => fab.click());
    expect(readChatShellState('test-shell-2').open).toBeUndefined();
  });

  it('persists the open state when the host controls open', () => {
    const onOpenChange = vi.fn();
    render({ defaultMode: 'floating', storageKey: 'test-shell-3', open: false, onOpenChange });
    expect(readChatShellState('test-shell-3').open).toBe(false);

    // The host opens the chat (controlled prop flips to true).
    render({ defaultMode: 'floating', storageKey: 'test-shell-3', open: true, onOpenChange });
    expect(readChatShellState('test-shell-3').open).toBe(true);

    // A reload seeds the host from the persisted flag.
    act(() => root.unmount());
    root = createRoot(container);
    render({ defaultMode: 'floating', storageKey: 'test-shell-3', open: true, onOpenChange });
    expect(container.querySelector('.nexus-chat-widget-shell__panel')).not.toBeNull();
  });
});
