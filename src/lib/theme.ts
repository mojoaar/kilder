export const THEMES = ['fjord', 'nordlys', 'ravn', 'skumring'] as const;
export type Theme = (typeof THEMES)[number];

export const MODES = ['light', 'dark', 'system'] as const;
export type Mode = (typeof MODES)[number];

export const THEME_COOKIE = 'kilder_theme';
export const THEME_STORAGE_KEY = 'kilder_theme';
export const DEFAULT_THEME: Theme = 'fjord';
export const DEFAULT_MODE: Mode = 'system';

export type ThemeChoice = { theme: Theme; mode: Mode };

/** Partial appearance override parsed from a stored browser object; only valid present fields survive. */
export type BootstrapOverrides = { theme?: Theme; mode?: Mode };

/** Parses a bootstrap input object into validated overrides; missing/invalid fields are omitted, never defaulted. */
export function parseBootstrapInput(value: unknown): BootstrapOverrides {
  if (!value || typeof value !== 'object') return {};
  const record = value as Record<string, unknown>;
  const overrides: BootstrapOverrides = {};
  if (isTheme(record.theme)) overrides.theme = record.theme;
  if (isMode(record.mode)) overrides.mode = record.mode;
  return overrides;
}

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

export function isMode(value: unknown): value is Mode {
  return typeof value === 'string' && (MODES as readonly string[]).includes(value);
}

export function resolveMode(mode: Mode, prefersDark: boolean): 'light' | 'dark' {
  if (mode === 'system') return prefersDark ? 'dark' : 'light';
  return mode;
}

export function parseThemeCookie(value: string | undefined): ThemeChoice {
  if (!value) return { theme: DEFAULT_THEME, mode: DEFAULT_MODE };
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object') return { theme: DEFAULT_THEME, mode: DEFAULT_MODE };
    const record = parsed as Record<string, unknown>;
    return {
      theme: isTheme(record.theme) ? record.theme : DEFAULT_THEME,
      mode: isMode(record.mode) ? record.mode : DEFAULT_MODE,
    };
  } catch {
    return { theme: DEFAULT_THEME, mode: DEFAULT_MODE };
  }
}

export type AppearanceInput = {
  cookie: string | undefined;
  preferred: { theme?: unknown; mode?: unknown } | null;
  siteDefaultTheme?: unknown;
};

/** Cookie → saved user preference → site default theme. */
export function chooseInitialAppearance({ cookie, preferred, siteDefaultTheme }: AppearanceInput): ThemeChoice {
  if (cookie) return parseThemeCookie(cookie);
  if (preferred && (isTheme(preferred.theme) || isMode(preferred.mode))) {
    return {
      theme: isTheme(preferred.theme) ? preferred.theme : DEFAULT_THEME,
      mode: isMode(preferred.mode) ? preferred.mode : DEFAULT_MODE,
    };
  }
  return {
    theme: isTheme(siteDefaultTheme) ? siteDefaultTheme : DEFAULT_THEME,
    mode: DEFAULT_MODE,
  };
}

export function serializeThemeCookie(choice: ThemeChoice): string {
  return JSON.stringify({ theme: choice.theme, mode: choice.mode });
}

/** Applies a theme choice to the live document and persists it in localStorage + cookie. Client only. */
export function applyThemeChoice(choice: ThemeChoice): void {
  const root = document.documentElement;
  root.setAttribute('data-k-theme', choice.theme);
  root.setAttribute('data-k-mode', resolveMode(choice.mode, window.matchMedia('(prefers-color-scheme: dark)').matches));
  root.style.colorScheme = root.getAttribute('data-k-mode') ?? 'dark';
  const serialized = serializeThemeCookie(choice);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, serialized);
  } catch {
    // storage can be unavailable in private mode; the cookie still works
  }
  document.cookie = `${THEME_COOKIE}=${encodeURIComponent(serialized)}; path=/; max-age=31536000; samesite=lax`;
}
