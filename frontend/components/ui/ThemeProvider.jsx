'use client';
import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';

/**
 * @typedef {'light'|'dark'} ThemeName
 * @typedef {{ theme: ThemeName, toggle: () => void }} ThemeContextValue
 * @typedef {{ children: import('react').ReactNode }} ThemeProviderProps
 */

/** @type {import('react').Context<ThemeContextValue>} */
const ThemeContext = createContext({ theme: 'light', toggle: () => {} });

/**
 * @param {ThemeProviderProps} props
 */
export function ThemeProvider({ children }) {
  /** @type {[ThemeName, import('react').Dispatch<import('react').SetStateAction<ThemeName>>]} */
  const [theme, setTheme] = useState('light');

  const applyTheme = useCallback((/** @type {ThemeName} */ next) => {
    setTheme(next);
    try { localStorage.setItem('theme', next); } catch {}
    document.documentElement.setAttribute('data-theme', next);
  }, []);

  useEffect(() => {
    /** @type {ThemeName} */
    const saved = (localStorage.getItem('theme') || 'light');
    setTheme(saved);
    document.documentElement.setAttribute('data-theme', saved);
  }, []);

  const toggle = useCallback(() => {
    const next = theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
  }, [theme, applyTheme]);

  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
