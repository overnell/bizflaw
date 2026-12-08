const SHORTLIST_KEY = 'dailysync:shortlist:v1';
const LEGACY_SHORTLIST_KEY = 'problem-radar:shortlist:v1';
const THEME_KEY = 'dailysync:theme';
const LEGACY_THEME_KEY = 'problem-radar:theme';

export type ThemeMode = 'light' | 'dark';

export function loadShortlistIds(): Set<string> {
  try {
    const raw =
      window.localStorage.getItem(SHORTLIST_KEY) ??
      window.localStorage.getItem(LEGACY_SHORTLIST_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

export function saveShortlistIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(SHORTLIST_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

export function loadThemeMode(): ThemeMode {
  try {
    const saved =
      window.localStorage.getItem(THEME_KEY) ??
      window.localStorage.getItem(LEGACY_THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark';
  }
  return 'light';
}

export function applyThemeMode(mode: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', mode === 'dark');
  }
  try {
    window.localStorage.setItem(THEME_KEY, mode);
  } catch {
    // ignore
  }
}
