const SHORTLIST_KEY = 'bizflaw:shortlist:v1';
const LEGACY_SHORTLIST_KEYS = ['dailysync:shortlist:v1', 'problem-radar:shortlist:v1'];
const THEME_KEY = 'bizflaw:theme';
const LEGACY_THEME_KEYS = ['dailysync:theme', 'problem-radar:theme'];

export type ThemeMode = 'light' | 'dark';

export function loadShortlistIds(): Set<string> {
  try {
    let raw = window.localStorage.getItem(SHORTLIST_KEY);
    if (!raw) {
      for (const legacyKey of LEGACY_SHORTLIST_KEYS) {
        raw = window.localStorage.getItem(legacyKey);
        if (raw) break;
      }
    }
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
    let saved = window.localStorage.getItem(THEME_KEY);
    if (!saved) {
      for (const legacyKey of LEGACY_THEME_KEYS) {
        saved = window.localStorage.getItem(legacyKey);
        if (saved) break;
      }
    }
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  if (typeof document !== 'undefined' && !document.documentElement.classList.contains('dark')) {
    return 'light';
  }
  return 'dark';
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
