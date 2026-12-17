// Theme persistence: localStorage 'prime-theme' = system | light | dark.
import type { Theme } from '@prime/contracts';

const STORAGE_KEY = 'prime-theme';

export function getTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  } catch {
    /* storage may be unavailable */
  }
  return 'system';
}

/** Apply the stored theme to `<html data-theme>` as early as possible. */
export function applyStoredTheme(): void {
  const apply = (theme: Theme) => {
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.setAttribute('data-theme', theme);
    } else {
      const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    }
  };
  apply(getTheme());
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => apply(getTheme()));
}

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* ignore */
  }
  document.documentElement.setAttribute('data-theme', theme);
  if (theme === 'system') {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }
}

export function cycleTheme(): Theme {
  const order: Theme[] = ['system', 'light', 'dark'];
  const current = getTheme();
  const next = order[(order.indexOf(current) + 1) % order.length] ?? 'system';
  setTheme(next);
  return next;
}