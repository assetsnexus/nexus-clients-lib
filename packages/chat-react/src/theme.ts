import {
  NEXUS_CHAT_DARK,
  NEXUS_CHAT_LIGHT,
  type NexusChatThemeTokens,
} from '@nexus/theme';

export type NexusChatTheme = {
  colorBg?: string;
  colorSurface?: string;
  colorText?: string;
  colorMuted?: string;
  colorAccent?: string;
  colorBorder?: string;
  fontFamily?: string;
  fontSize?: string;
  radius?: string;
  density?: 'compact' | 'comfortable';
};

/**
 * Build a `NexusChatTheme` from a canonical `@nexus/theme` chat palette so the
 * chat surfaces share one source of truth with the desktop shell and the app.
 */
function chatTheme(tokens: NexusChatThemeTokens): NexusChatTheme {
  return {
    colorBg: tokens.bg,
    colorSurface: tokens.surface,
    colorText: tokens.text,
    colorMuted: tokens.muted,
    colorAccent: tokens.accent,
    colorBorder: tokens.border,
    fontFamily: tokens.fontFamily,
    fontSize: '14px',
    radius: '10px',
    density: 'comfortable',
  };
}

export const DEFAULT_THEME: NexusChatTheme = chatTheme(NEXUS_CHAT_DARK);

/**
 * Bundled theme presets. Chat-react ships these so a host can switch a whole
 * surface between the two shipped modes without hand-authoring vars. Custom
 * third/fourth themes (from an SDK user / Nexus OAuth app) are a later phase and
 * simply build another `NexusChatTheme`.
 */
export const DARK_THEME: NexusChatTheme = chatTheme(NEXUS_CHAT_DARK);

export const LIGHT_THEME: NexusChatTheme = chatTheme(NEXUS_CHAT_LIGHT);

export const NEXUS_THEME_PRESETS = {
  light: LIGHT_THEME,
  dark: DARK_THEME,
} as const;

export type NexusThemePresetName = keyof typeof NEXUS_THEME_PRESETS;

/** The theme object for a shipped preset name. */
export function resolveThemePreset(name: NexusThemePresetName | null | undefined): NexusChatTheme {
  return NEXUS_THEME_PRESETS[name === 'light' ? 'light' : 'dark'];
}

const VAR_MAP: Record<keyof NexusChatTheme, string> = {
  colorBg: '--nx-chat-bg',
  colorSurface: '--nx-chat-surface',
  colorText: '--nx-chat-text',
  colorMuted: '--nx-chat-muted',
  colorAccent: '--nx-chat-accent',
  colorBorder: '--nx-chat-border',
  fontFamily: '--nx-chat-font',
  fontSize: '--nx-chat-font-size',
  radius: '--nx-chat-radius',
  density: '--nx-chat-density',
};

export function themeToCssVars(theme: NexusChatTheme = {}): Record<string, string> {
  const merged = { ...DEFAULT_THEME, ...theme };
  const out: Record<string, string> = {};
  for (const key of Object.keys(VAR_MAP) as (keyof NexusChatTheme)[]) {
    const val = merged[key];
    if (val != null && val !== '') {
      out[VAR_MAP[key]] = String(val);
    }
  }
  if (merged.density === 'compact') {
    out['--nx-chat-gap'] = '6px';
    out['--nx-chat-pad'] = '8px';
  } else {
    out['--nx-chat-gap'] = '10px';
    out['--nx-chat-pad'] = '12px';
  }
  return out;
}

export function applyThemeToElement(el: HTMLElement, theme: NexusChatTheme = {}): void {
  const vars = themeToCssVars(theme);
  for (const [k, v] of Object.entries(vars)) {
    el.style.setProperty(k, v);
  }
}

/** Apply one of the bundled presets to an element. */
export function applyThemePresetToElement(
  el: HTMLElement,
  name: NexusThemePresetName | null | undefined,
): void {
  applyThemeToElement(el, resolveThemePreset(name));
}
