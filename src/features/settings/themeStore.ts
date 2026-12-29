import { useLayoutEffect } from 'react';
import { create } from 'zustand';
import { loadTheme, saveTheme, type Theme } from './storage';

/** The user's theme choice (Settings → Appearance). Device-level, persisted to localStorage. */
interface ThemeState {
  theme: Theme;
  setTheme(theme: Theme): void;
}

export const useThemeStore = create<ThemeState>((set) => ({
  theme: loadTheme(),
  setTheme(theme) {
    set({ theme });
    saveTheme(theme);
  },
}));

/**
 * Applies the chosen theme to <html> while the calling page is mounted. Only the dashboard has a
 * light design, so only `DashboardPage` calls this and leaving it restores the dark default.
 * A layout effect, so the page never paints in the wrong theme first.
 */
export function useDashboardTheme(): void {
  const theme = useThemeStore((s) => s.theme);
  useLayoutEffect(() => {
    if (theme === 'dark') return; // the default token values
    const root = document.documentElement;
    root.dataset.theme = theme;
    return () => {
      delete root.dataset.theme;
    };
  }, [theme]);
}
