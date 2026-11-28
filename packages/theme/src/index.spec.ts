import { describe, expect, it } from 'vitest';
import {
  NEXUS_CHAT_DARK,
  NEXUS_CHAT_LIGHT,
  NEXUS_DARK_TOKENS,
  NEXUS_LIGHT_TOKENS,
  chatThemeTokens,
  normalizeThemeMode,
  resolveThemeMode,
  themeCssBlock,
  themeCssVars,
  themeTokens,
  themeVarName,
} from './index.js';

describe('@nexus/theme', () => {
  it('defaults an unknown/absent mode to dark', () => {
    expect(normalizeThemeMode(undefined)).toBe('dark');
    expect(normalizeThemeMode('nope')).toBe('dark');
    expect(normalizeThemeMode('light')).toBe('light');
    expect(normalizeThemeMode('system')).toBe('system');
  });

  it('resolves system against the OS preference', () => {
    expect(resolveThemeMode('light', true)).toBe('light');
    expect(resolveThemeMode('dark', false)).toBe('dark');
    expect(resolveThemeMode('system', true)).toBe('dark');
    expect(resolveThemeMode('system', false)).toBe('light');
  });

  it('ships distinct light and dark palettes with the same keys', () => {
    expect(Object.keys(NEXUS_LIGHT_TOKENS).sort()).toEqual(
      Object.keys(NEXUS_DARK_TOKENS).sort(),
    );
    expect(NEXUS_LIGHT_TOKENS.bg).not.toBe(NEXUS_DARK_TOKENS.bg);
    expect(NEXUS_LIGHT_TOKENS.text).not.toBe(NEXUS_DARK_TOKENS.text);
  });

  it('returns the token set for a resolved theme', () => {
    expect(themeTokens('light')).toBe(NEXUS_LIGHT_TOKENS);
    expect(themeTokens('dark')).toBe(NEXUS_DARK_TOKENS);
    expect(chatThemeTokens('light')).toBe(NEXUS_CHAT_LIGHT);
    expect(chatThemeTokens('dark')).toBe(NEXUS_CHAT_DARK);
  });

  it('maps camelCase keys to --nx- kebab CSS variables', () => {
    expect(themeVarName('surfaceRaised')).toBe('--nx-surface-raised');
    expect(themeVarName('bg')).toBe('--nx-bg');
    const vars = themeCssVars('light');
    expect(vars['--nx-bg']).toBe(NEXUS_LIGHT_TOKENS.bg);
    expect(vars['--nx-text']).toBe(NEXUS_LIGHT_TOKENS.text);
  });

  it('renders a scoped CSS block', () => {
    const css = themeCssBlock('light', '[data-nexus-theme="light"]');
    expect(css.startsWith('[data-nexus-theme="light"] {')).toBe(true);
    expect(css).toContain(`--nx-bg: ${NEXUS_LIGHT_TOKENS.bg};`);
  });
});
