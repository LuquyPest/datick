import React, { createContext, useContext, useEffect, useState } from 'react';
import { getDisplayPrefs, updateDisplayPrefs, useDisplayPrefs } from '../utils/displayPrefs';

const ThemeCtx = createContext({ theme: 'dark', toggle: () => {} });
export const useTheme = () => useContext(ThemeCtx);

// v12 (ROADMAP 3.6): the theme follows the account (utils/displayPrefs.js)
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => getDisplayPrefs().theme ?? localStorage.getItem('theme') ?? 'dark');
  const accountTheme = useDisplayPrefs().theme;
  useEffect(() => { if (accountTheme === 'dark' || accountTheme === 'light') setTheme(accountTheme); }, [accountTheme]);

  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    try { localStorage.setItem('theme', theme); } catch { /* storage unavailable */ }
  }, [theme]);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    updateDisplayPrefs({ theme: next }).catch(() => {});
  };

  return (
    <ThemeCtx.Provider value={{ theme, toggle }}>
      {children}
    </ThemeCtx.Provider>
  );
}
