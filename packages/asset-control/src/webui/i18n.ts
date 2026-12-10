/**
 * Asset webview i18n. The SDK owns the canonical locale list and the resolution
 * rule; each bundle carries its own dictionaries. The asset instance's default
 * locale comes from its operation location (country/region), then the caller's
 * preference, then English.
 */

export const ASSET_WEBUI_LOCALES = [
  'en',
  'de',
  'es',
  'fr',
  'it',
  'pt',
  'nl',
  'pl',
  'tr',
  'ru',
  'uk',
  'et',
  'ar',
  'hi',
  'zh',
  'ja',
  'ko',
] as const

export type AssetWebUiLocale = (typeof ASSET_WEBUI_LOCALES)[number]

function base(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0]
}

/**
 * Resolve the locale to use. Precedence: explicit request → asset default →
 * caller preference → English. Only locales in `allowed` are returned.
 */
export function resolveLocale(input: {
  requested?: string | null
  assetDefault?: string | null
  caller?: string | null
  allowed?: readonly string[]
  fallback?: string
}): string {
  const allowed: readonly string[] =
    Array.isArray(input.allowed) && input.allowed.length
      ? input.allowed
      : ASSET_WEBUI_LOCALES
  const fallback = input.fallback && allowed.includes(input.fallback) ? input.fallback : allowed[0]
  const candidates = [input.requested, input.assetDefault, input.caller]
  for (const candidate of candidates) {
    const want = base(candidate)
    if (!want) continue
    const match = allowed.find((locale) => base(locale) === want)
    if (match) return match
  }
  return fallback
}

export type TranslateFn = (key: string, vars?: Record<string, string | number>) => string

/** Create a translator over a dictionary with English fallback. */
export function createTranslator(
  locale: string,
  dictionaries: Record<string, Record<string, string>>,
): TranslateFn {
  const primary = dictionaries[locale] || dictionaries.en || {}
  const fallback = dictionaries.en || {}
  return (key, vars) => {
    let text = primary[key] != null ? primary[key] : fallback[key] != null ? fallback[key] : key
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{${name}\\}`, 'g'), String(value))
      }
    }
    return text
  }
}
