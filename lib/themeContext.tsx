'use client';

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';

// Two themes only — dark (default) and light. No system mode.
export type Theme = 'dark' | 'light';

interface ThemeCtx {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
}

const ThemeContext = createContext<ThemeCtx>({
  theme: 'dark',
  toggleTheme: () => {},
  setTheme: () => {},
});

// Mobile browser chrome — matches --bg for each theme so the iOS Safari
// address bar / notch area picks up the right color.
const THEME_COLORS = { dark: '#11131a', light: '#faf7f1' } as const;

function setMetaThemeColor(color: string) {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = color;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('dark');

  // Load saved theme on mount. Any legacy 'system' value → dark.
  useEffect(() => {
    const saved = localStorage.getItem('eo-theme');
    if (saved === 'light') setThemeState('light');
    else setThemeState('dark');
  }, []);

  // Apply resolved theme to DOM + persist.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem('eo-theme', theme);
    setMetaThemeColor(THEME_COLORS[theme]);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setThemeState((p) => (p === 'dark' ? 'light' : 'dark'));
  }, []);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
