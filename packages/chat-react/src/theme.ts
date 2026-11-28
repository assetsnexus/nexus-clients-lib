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

export const DEFAULT_THEME: NexusChatTheme = {
  colorBg: '#0f1117',
  colorSurface: '#1a1d27',
  colorText: '#e8eaef',
  colorMuted: '#8b919e',
  colorAccent: '#5b8def',
  colorBorder: '#2a2f3d',
  fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
  fontSize: '14px',
  radius: '10px',
  density: 'comfortable',
};

/**
 * Bundled theme presets. Chat-react ships these so a host can switch a whole
 * surface between the two shipped modes without hand-authoring vars. Custom
 * third/fourth themes (from an SDK user / Nexus OAuth app) are a later phase and
 * simply build another `NexusChatTheme`.
 */
export const DARK_THEME: NexusChatTheme = { ...DEFAULT_THEME };

export const LIGHT_THEME: NexusChatTheme = {
  colorBg: '#f6f8fb',
  colorSurface: '#ffffff',
  colorText: '#0f172a',
  colorMuted: '#64748b',
  colorAccent: '#2563eb',
  colorBorder: '#dbe2ea',
  fontFamily: "'Open Sans Variable', 'Open Sans', system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  fontSize: '14px',
  radius: '10px',
  density: 'comfortable',
};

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
