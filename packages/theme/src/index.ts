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

/**
 * A selectable theme. `baseMode` decides the contrast family (so hosts can pick
 * the right logo / fallbacks); `id` is what the schedule stores.
 *
 * Phase one ships `light` and `dark`; a partner/SDK-user theme appends another
 * definition here (or the host passes its own list — see `findThemeDefinition`).
 */
export type NexusThemeDefinition = {
  id: string;
  label: string;
  baseMode: ResolvedTheme;
  tokens: NexusThemeTokens;
  chat: NexusChatThemeTokens;
};

export const NEXUS_THEME_DEFINITIONS: NexusThemeDefinition[] = [
  { id: 'light', label: 'Light', baseMode: 'light', tokens: NEXUS_LIGHT_TOKENS, chat: NEXUS_CHAT_LIGHT },
  { id: 'dark', label: 'Dark', baseMode: 'dark', tokens: NEXUS_DARK_TOKENS, chat: NEXUS_CHAT_DARK },
];

/** Derive a chat palette from app tokens (used by `defineTheme`). */
export function chatFromTokens(tokens: NexusThemeTokens): NexusChatThemeTokens {
  return {
    bg: tokens.bg,
    surface: tokens.surface,
    text: tokens.text,
    muted: tokens.textMuted,
    accent: tokens.accent,
    border: tokens.border,
    fontFamily: tokens.fontFamily,
  };
}

/** Build a theme definition; `chat` is derived from `tokens` when omitted. */
export function defineTheme(input: {
  id: string;
  label: string;
  baseMode?: ResolvedTheme;
  tokens: NexusThemeTokens;
  chat?: NexusChatThemeTokens;
}): NexusThemeDefinition {
  const baseMode = input.baseMode ?? 'dark';
  return {
    id: input.id,
    label: input.label,
    baseMode,
    tokens: input.tokens,
    chat: input.chat ?? chatFromTokens(input.tokens),
  };
}

/**
 * The active theme registry. Starts as the two bundled themes; `registerThemes`
 * replaces it (e.g. a partner app ships only its own brand themes), `addTheme`
 * appends/overrides one, and `resetThemes` restores the SDK defaults.
 */
let registry: NexusThemeDefinition[] = [...NEXUS_THEME_DEFINITIONS];

export function getThemeDefinitions(): NexusThemeDefinition[] {
  return registry;
}

export function registerThemes(definitions: NexusThemeDefinition[]): void {
  registry = definitions.length ? [...definitions] : [...NEXUS_THEME_DEFINITIONS];
}

export function addTheme(definition: NexusThemeDefinition): void {
  registry = [...registry.filter((d) => d.id !== definition.id), definition];
}

export function resetThemes(): void {
  registry = [...NEXUS_THEME_DEFINITIONS];
}

/** Look up a theme definition; unknown/absent falls back to the dark theme. */
export function findThemeDefinition(
  id: string | null | undefined,
  definitions: readonly NexusThemeDefinition[] = getThemeDefinitions(),
): NexusThemeDefinition {
  const match = definitions.find((d) => d.id === id);
  return (
    match ??
    definitions.find((d) => d.id === 'dark') ??
    definitions[0] ??
    NEXUS_THEME_DEFINITIONS[1]!
  );
}

/**
 * How the client picks a theme.
 *  - `auto`: by the user's local clock (light between `lightStartHour` and
 *    `lightEndHour`), using `lightThemeId` / `darkThemeId`;
 *  - manual: `manualThemeId`.
 */
export type ThemeSchedule = {
  auto: boolean;
  /** Local hour (0-23) the light period starts. */
  lightStartHour: number;
  /** Local hour (0-23) the light period ends (exclusive). */
  lightEndHour: number;
  /** Theme id used when `auto` is off. */
  manualThemeId: string;
  /** Which loaded theme is the "light" one (used by auto mode). */
  lightThemeId: string;
  /** Which loaded theme is the "dark" one (used by auto mode). */
  darkThemeId: string;
};

export const DEFAULT_THEME_SCHEDULE: ThemeSchedule = {
  auto: true,
  lightStartHour: 6,
  lightEndHour: 20,
  manualThemeId: 'dark',
  lightThemeId: 'light',
  darkThemeId: 'dark',
};

function hour(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.min(23, Math.max(0, Math.round(n))) : fallback;
}

function themeId(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

/**
 * Coerce a persisted/patched schedule. Accepts the legacy `theme` string
 * (`light` | `dark` | `system`) so an older settings file migrates cleanly:
 * `system` becomes auto-by-time, an explicit theme becomes manual.
 */
export function normalizeThemeSchedule(raw: unknown): ThemeSchedule {
  if (raw === 'system') return { ...DEFAULT_THEME_SCHEDULE, auto: true };
  if (raw === 'light' || raw === 'dark') {
    return { ...DEFAULT_THEME_SCHEDULE, auto: false, manualThemeId: raw };
  }
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    auto: typeof value.auto === 'boolean' ? value.auto : DEFAULT_THEME_SCHEDULE.auto,
    lightStartHour: hour(value.lightStartHour, DEFAULT_THEME_SCHEDULE.lightStartHour),
    lightEndHour: hour(value.lightEndHour, DEFAULT_THEME_SCHEDULE.lightEndHour),
    manualThemeId: themeId(value.manualThemeId, DEFAULT_THEME_SCHEDULE.manualThemeId),
    lightThemeId: themeId(value.lightThemeId, DEFAULT_THEME_SCHEDULE.lightThemeId),
    darkThemeId: themeId(value.darkThemeId, DEFAULT_THEME_SCHEDULE.darkThemeId),
  };
}

/** True when the local wall-clock hour is inside the light window. */
export function isDaylight(
  now: Date,
  lightStartHour: number,
  lightEndHour: number,
): boolean {
  const h = now.getHours();
  const start = hour(lightStartHour, DEFAULT_THEME_SCHEDULE.lightStartHour);
  const end = hour(lightEndHour, DEFAULT_THEME_SCHEDULE.lightEndHour);
  if (start === end) return false;
  return start < end ? h >= start && h < end : h >= start || h < end;
}

/** The theme id the schedule picks at `now`. */
export function resolveScheduledThemeId(
  schedule: ThemeSchedule,
  now: Date = new Date(),
): string {
  if (!schedule.auto) return schedule.manualThemeId;
  return isDaylight(now, schedule.lightStartHour, schedule.lightEndHour)
    ? schedule.lightThemeId
    : schedule.darkThemeId;
}

/**
 * Definitions ordered for the manual picker: the configured dark theme first,
 * then the configured light theme, then the rest.
 */
export function orderedThemeDefinitions(
  lightThemeId: string,
  darkThemeId: string,
  definitions: readonly NexusThemeDefinition[] = getThemeDefinitions(),
): NexusThemeDefinition[] {
  const first = findThemeDefinition(darkThemeId, definitions);
  const second = findThemeDefinition(lightThemeId, definitions);
  const rest = definitions.filter((d) => d.id !== first.id && d.id !== second.id);
  return [first, ...(second.id === first.id ? [] : [second]), ...rest];
}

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

/**
 * App-chrome CSS (portfolio header style): pill buttons, account chip, role
 * badge, and the round theme toggle. Token-driven (`--nx-*`), so a host that
 * applies `themeCssVars` gets the matching look. Inject once, then use the
 * `nx-*` classes. Kept as a string so a framework-agnostic package can ship it.
 */
export const NEXUS_CHROME_CSS = `
.nx-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid transparent;border-radius:999px;padding:9px 14px;font-weight:700;font-size:14px;cursor:pointer;background:var(--nx-surface-raised);color:var(--nx-text);font-family:inherit}
.nx-btn:disabled{opacity:.6;cursor:not-allowed}
.nx-btn--sm{padding:6px 10px;font-size:12px;border-radius:999px}
.nx-btn--ghost{background:transparent;border-color:var(--nx-border)}
.nx-btn--ghost:hover:not(:disabled){border-color:var(--nx-accent-border);color:var(--nx-accent-soft)}
.nx-auth-chip{display:flex;align-items:center;gap:8px}
.nx-auth-chip__email{font-size:13px;color:var(--nx-text-muted);max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nx-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:var(--nx-surface-alt);color:var(--nx-text-muted);border:1px solid var(--nx-border)}
.nx-theme-toggle{width:34px;height:34px;border-radius:999px;cursor:pointer;font-size:15px;line-height:1;border:1px solid var(--nx-border);background:var(--nx-surface);color:var(--nx-text)}
.nx-theme-toggle:hover{border-color:var(--nx-accent-border);color:var(--nx-accent-soft)}
`.trim();

/*
 * Theme-agnostic brand wordmark visibility: render both PNG variants with these
 * classes and the active `data-nexus-theme` picks one.
 */
export const NEXUS_LOGO_CSS = `
.nx-logo-light{display:none}
.nx-logo-dark{display:block}
:root[data-nexus-theme='light'] .nx-logo-light{display:block}
:root[data-nexus-theme='light'] .nx-logo-dark{display:none}
`.trim();

/** Fonts used by the light palette (informational; hosts load their own). */
export const NEXUS_THEME_FONT_HINT =
  "The light theme uses 'Open Sans' when available and falls back to the system UI font.";
/** The `--nx-*` CSS variables for a token set (any theme, built-in or custom). */
export function tokensToCssVars(tokens: NexusThemeTokens): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    out[themeVarName(key)] = value;
  }
  return out;
}

/** The `--nx-*` CSS variables for a resolved theme. */
export function themeCssVars(theme: ResolvedTheme): Record<string, string> {
  return tokensToCssVars(themeTokens(theme));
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
