import { describe, expect, it } from 'vitest';
import { buildContactThreadIndex } from '@nexus/chat-core';
import { DEFAULT_THEME, LIGHT_THEME, DARK_THEME, NEXUS_THEME_PRESETS, resolveThemePreset, themeToCssVars } from './theme.js';

describe('theme presets', () => {
  it('ships light and dark presets with distinct grounds', () => {
    expect(DARK_THEME).toEqual(DEFAULT_THEME);
    expect(LIGHT_THEME.colorBg).not.toBe(DARK_THEME.colorBg);
    expect(LIGHT_THEME.colorText).not.toBe(DARK_THEME.colorText);
    expect(NEXUS_THEME_PRESETS).toEqual({ light: LIGHT_THEME, dark: DARK_THEME });
  });

  it('resolves an unknown/absent name to dark for backward compatibility', () => {
    expect(resolveThemePreset('light')).toBe(LIGHT_THEME);
    expect(resolveThemePreset('dark')).toBe(DARK_THEME);
    expect(resolveThemePreset(null)).toBe(DARK_THEME);
    expect(resolveThemePreset(undefined)).toBe(DARK_THEME);
  });

  it('maps the light preset onto the chat CSS variables', () => {
    const vars = themeToCssVars(LIGHT_THEME);
    expect(vars['--nx-chat-bg']).toBe(LIGHT_THEME.colorBg);
    expect(vars['--nx-chat-text']).toBe(LIGHT_THEME.colorText);
  });
});

describe('themeToCssVars', () => {
  it('maps theme fields to CSS custom properties', () => {
    const vars = themeToCssVars({ colorAccent: '#ff0000', density: 'compact' });
    expect(vars['--nx-chat-accent']).toBe('#ff0000');
    expect(vars['--nx-chat-bg']).toBe(DEFAULT_THEME.colorBg);
    expect(vars['--nx-chat-gap']).toBe('6px');
  });

  it('uses comfortable spacing by default', () => {
    const vars = themeToCssVars({});
    expect(vars['--nx-chat-gap']).toBe('10px');
  });

  it('sorts contacts via buildContactThreadIndex when rows exist', () => {
    const index = buildContactThreadIndex(
      [
        { id: 'a', name: 'Alpha', type: 'agent' },
        { id: 'b', name: 'Beta', type: 'user' },
      ],
      [
        {
          conversationId: 'c1',
          agentId: 'b',
          lastActivityAt: '2026-02-01T00:00:00Z',
          hasMessages: true,
        },
      ],
    );
    expect(index[0]?.contactId).toBe('b');
  });
});
