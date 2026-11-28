/**
 * `@nexus/theme` — the canonical Nexus light/dark theme tokens.
 *
 * Framework- and platform-agnostic (no React, no DOM at import time). Every
 * client derives its colours from here so the desktop shell, the React chat
 * (`chat-react`), the portal and the Nexus app share one palette:
 *
 *   - desktop: `renderer/theme` re-exports these tokens and injects `--nx-*`
 *   - chat:    `chat-react` builds `LIGHT_THEME`/`DARK_THEME` from `chatThemeFor`
 *   - mobile:  `anx-app` maps its semantic colour keys onto `themeTokens`
 *
 * Phase one ships `light` and `dark`; a partner/SDK-user theme would add another
 * `NexusThemeTokens` entry (see `NEXUS_THEME_TOKENS`).
 */

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

/** App-shell palette (backgrounds, surfaces, borders, text, accents, status). */
export type NexusThemeTokens = {
  bg: string;
  bgDeep: string;
  surface: string;
  surfaceAlt: string;
  surfaceRaised: string;
  border: string;
  borderSoft: string;
  borderStrong: string;
  text: string;
  textSoft: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  error: string;
  errorBg: string;
  violet: string;
  info: string;
  onAccent: string;
  fontFamily: string;
};

/**
 * Dark palette — the values the desktop shipped before the theme rework, kept
 * byte-identical so dark mode does not regress.
 */
export const NEXUS_DARK_TOKENS: NexusThemeTokens = {
  bg: '#0f1419',
  bgDeep: '#0b0f14',
  surface: '#151b22',
  surfaceAlt: '#12171c',
  surfaceRaised: '#1c2430',
  border: '#2a333d',
  borderSoft: '#222b34',
  borderStrong: '#3a4654',
  text: '#e8eef4',
  textSoft: '#cbd5e1',
  textSecondary: '#9aa7b5',
  textMuted: '#6b7784',
  accent: '#2f5c9e',
  accentSoft: '#7fb2ff',
  accentBorder: '#3f6cb0',
  success: '#4ade80',
  successBg: '#0f1f18',
  warning: '#fbbf24',
  warningBg: '#2a2312',
  error: '#f2a1a1',
  errorBg: '#241314',
  violet: '#d8a5ff',
  info: '#4c8bf5',
  onAccent: '#ffffff',
  fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
};

/**
 * Light palette — the portfolio (`web-nexus-portfolio`) design system: Xchange
 * blue brand, mist/haze grounds, ink text, Open Sans.
 */
export const NEXUS_LIGHT_TOKENS: NexusThemeTokens = {
  bg: '#f6f8fb',
  bgDeep: '#eef2f7',
  surface: '#ffffff',
  surfaceAlt: '#eef2f7',
  surfaceRaised: '#e6ecf3',
  border: '#dbe2ea',
  borderSoft: '#e6ecf2',
  borderStrong: '#c3cdd8',
  text: '#0f172a',
  textSoft: '#334155',
  textSecondary: '#475569',
  textMuted: '#64748b',
  accent: '#2563eb',
  accentSoft: '#1d4ed8',
  accentBorder: '#2563eb',
  success: '#15803d',
  successBg: '#e7f6ec',
  warning: '#b45309',
  warningBg: '#fdf3d8',
  error: '#b91c1c',
  errorBg: '#fdecec',
  violet: '#7c3aed',
  info: '#2563eb',
  onAccent: '#ffffff',
  fontFamily:
    "'Open Sans', 'Open Sans Variable', system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
};

export const NEXUS_THEME_TOKENS: Record<ResolvedTheme, NexusThemeTokens> = {
  light: NEXUS_LIGHT_TOKENS,
  dark: NEXUS_DARK_TOKENS,
};

/** Chat-surface palette subset (`--nx-chat-*`). */
export type NexusChatThemeTokens = {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
  fontFamily: string;
};

/** Chat dark palette — the exact values `chat-react` shipped before the rework. */
export const NEXUS_CHAT_DARK: NexusChatThemeTokens = {
  bg: '#0f1117',
  surface: '#1a1d27',
  text: '#e8eaef',
  muted: '#8b919e',
  accent: '#5b8def',
  border: '#2a2f3d',
  fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
};

/** Chat light palette. */
export const NEXUS_CHAT_LIGHT: NexusChatThemeTokens = {
  bg: '#f6f8fb',
  surface: '#ffffff',
  text: '#0f172a',
  muted: '#64748b',
  accent: '#2563eb',
  border: '#dbe2ea',
  fontFamily:
    "'Open Sans Variable', 'Open Sans', system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
};

export const NEXUS_CHAT_THEMES: Record<ResolvedTheme, NexusChatThemeTokens> = {
  light: NEXUS_CHAT_LIGHT,
  dark: NEXUS_CHAT_DARK,
};

/** Normalize a stored/incoming mode. Defaults to dark (the app's historical look). */
export function normalizeThemeMode(raw: unknown): ThemeMode {
  return raw === 'light' || raw === 'system' || raw === 'dark' ? raw : 'dark';
}

/** Resolve `system` against the OS preference. */
export function resolveThemeMode(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return prefersDark ? 'dark' : 'light';
}

/** App-shell tokens for a resolved theme. */
export function themeTokens(theme: ResolvedTheme): NexusThemeTokens {
  return NEXUS_THEME_TOKENS[theme];
}

/** Chat tokens for a resolved theme. */
export function chatThemeTokens(theme: ResolvedTheme): NexusChatThemeTokens {
  return NEXUS_CHAT_THEMES[theme];
}

/** `bg` → `--nx-bg`, `surfaceRaised` → `--nx-surface-raised`. */
export function themeVarName(key: string): string {
  return `--nx-${key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
}

/** The `--nx-*` CSS variables for a resolved theme. */
export function themeCssVars(theme: ResolvedTheme): Record<string, string> {
  const tokens = themeTokens(theme);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    out[themeVarName(key)] = value;
  }
  return out;
}

/**
 * A CSS block defining the variables for one theme. Hosts that ship a static
 * stylesheet can paste this; hosts that inject at runtime call it directly.
 */
export function themeCssBlock(theme: ResolvedTheme, selector: string): string {
  const vars = themeCssVars(theme);
  const body = Object.entries(vars)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${body}\n}`;
}
