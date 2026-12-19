import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'ms:theme';
const DEFAULT_THEME: Theme = 'system';
const THEME_COLORS: Record<ResolvedTheme, string> = {
  dark: '#131417',
  light: '#f7f6f3'
};
const THEME_ORDER: Theme[] = ['system', 'light', 'dark'];

const listeners = new Set<() => void>();
let mediaQuery: MediaQueryList | null = null;
let mediaBound = false;

function getMediaQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  if (!mediaQuery) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  }
  return mediaQuery;
}

export function systemTheme(): ResolvedTheme {
  return getMediaQuery()?.matches ? 'dark' : 'light';
}

export function resolveTheme(theme: Theme): ResolvedTheme {
  return theme === 'system' ? systemTheme() : theme;
}

function bindMediaListener(): void {
  if (mediaBound) return;
  const mq = getMediaQuery();
  if (!mq) return;
  mediaBound = true;
  const onChange = () => {
    if (currentTheme() === 'system') {
      applyTheme('system', false);
    }
  };
  mq.addEventListener('change', onChange);
}

export function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' || value === 'system' ? value : null;
  } catch {
    return null;
  }
}

export function currentTheme(): Theme {
  const pref = document.documentElement.dataset.themePreference;
  if (pref === 'light' || pref === 'dark' || pref === 'system') return pref;
  return storedTheme() ?? DEFAULT_THEME;
}

export function nextTheme(theme: Theme): Theme {
  const index = THEME_ORDER.indexOf(theme);
  return THEME_ORDER[(index + 1) % THEME_ORDER.length];
}

export function applyTheme(theme: Theme, persist = false): void {
  bindMediaListener();
  const root = document.documentElement;
  const resolved = resolveTheme(theme);
  root.dataset.themePreference = theme;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLORS[resolved]);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
    }
  }
  listeners.forEach((listener) => listener());
}

export function setTheme(theme: Theme): void {
  applyTheme(theme, true);
}

export function toggleTheme(): void {
  setTheme(nextTheme(currentTheme()));
}

function subscribe(listener: () => void): () => void {
  bindMediaListener();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => DEFAULT_THEME);
}
