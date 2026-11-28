import { describe, expect, it } from 'vitest';
import {
  NEXUS_CHAT_DARK,
  NEXUS_CHAT_LIGHT,
  NEXUS_CHROME_CSS,
  NEXUS_DARK_TOKENS,
  NEXUS_LIGHT_TOKENS,
  NEXUS_LOGO_CSS,
  NEXUS_THEME_DEFINITIONS,
  chatThemeTokens,
  addTheme,
  defineTheme,
  findThemeDefinition,
  getThemeDefinitions,
  isDaylight,
  normalizeThemeMode,
  normalizeThemeSchedule,
  orderedThemeDefinitions,
  registerThemes,
  resetThemes,
  resolveScheduledThemeId,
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

  it('ships the chrome + logo CSS recipe', () => {
    expect(NEXUS_CHROME_CSS).toContain('.nx-theme-toggle');
    expect(NEXUS_CHROME_CSS).toContain('.nx-auth-chip');
    expect(NEXUS_CHROME_CSS).toContain('--nx-border');
    expect(NEXUS_LOGO_CSS).toContain(".nx-logo-light{display:none}");
    expect(NEXUS_LOGO_CSS).toContain("[data-nexus-theme='light']");
  });
});

describe('theme definitions + schedule', () => {
  it('ships light and dark definitions and falls back to dark', () => {
    expect(NEXUS_THEME_DEFINITIONS.map((d) => d.id)).toEqual(['light', 'dark']);
    expect(findThemeDefinition('light').id).toBe('light');
    expect(findThemeDefinition('nope').id).toBe('dark');
    expect(findThemeDefinition(null).id).toBe('dark');
  });

  it('migrates a legacy theme string', () => {
    expect(normalizeThemeSchedule('light')).toMatchObject({ auto: false, manualThemeId: 'light' });
    expect(normalizeThemeSchedule('system')).toMatchObject({ auto: true });
    expect(normalizeThemeSchedule(undefined)).toMatchObject({ auto: true, lightStartHour: 6, lightEndHour: 20 });
  });

  it('detects the daylight window (incl. crossing midnight)', () => {
    const at = (h: number) => new Date(2026, 0, 1, h, 30, 0);
    expect(isDaylight(at(9), 6, 20)).toBe(true);
    expect(isDaylight(at(21), 6, 20)).toBe(false);
    expect(isDaylight(at(2), 22, 6)).toBe(true);
    expect(isDaylight(at(12), 22, 6)).toBe(false);
  });

  it('resolves auto by time and manual by id', () => {
    const auto = normalizeThemeSchedule({ auto: true, lightStartHour: 6, lightEndHour: 20 });
    expect(resolveScheduledThemeId(auto, new Date(2026, 0, 1, 9, 0, 0))).toBe('light');
    expect(resolveScheduledThemeId(auto, new Date(2026, 0, 1, 22, 0, 0))).toBe('dark');
    const manual = normalizeThemeSchedule({ auto: false, manualThemeId: 'light' });
    expect(resolveScheduledThemeId(manual, new Date(2026, 0, 1, 22, 0, 0))).toBe('light');
  });

  it('orders the picker with the configured dark then light first', () => {
    expect(orderedThemeDefinitions('light', 'dark').map((d) => d.id)).toEqual(['dark', 'light']);
    const custom = [
      ...NEXUS_THEME_DEFINITIONS,
      { id: 'midnight', label: 'Midnight', baseMode: 'dark' as const, tokens: NEXUS_DARK_TOKENS, chat: NEXUS_CHAT_DARK },
    ];
    expect(orderedThemeDefinitions('light', 'midnight', custom).map((d) => d.id)).toEqual([
      'midnight',
      'light',
      'dark',
    ]);
  });

  it('lets a host inject or overwrite themes via the registry', () => {
    const brand = defineTheme({
      id: 'brand',
      label: 'Brand',
      baseMode: 'light',
      tokens: { ...NEXUS_LIGHT_TOKENS, accent: '#ff6600' },
    });
    expect(brand.chat.accent).toBe('#ff6600');
    try {
      addTheme(brand);
      expect(getThemeDefinitions().map((d) => d.id)).toContain('brand');
      expect(findThemeDefinition('brand').label).toBe('Brand');
      registerThemes([brand]);
      expect(getThemeDefinitions().map((d) => d.id)).toEqual(['brand']);
      expect(findThemeDefinition('missing').id).toBe('brand');
    } finally {
      resetThemes();
    }
    expect(getThemeDefinitions().map((d) => d.id)).toEqual(['light', 'dark']);
  });
});
