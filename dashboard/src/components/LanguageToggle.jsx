import React from 'react';
import { Languages } from 'lucide-react';
import api from '../api';
import { getLang, setLang, LANGS, LANG_NAMES } from '../i18n';

const persist = lang => api.put('/profile/language', { lang });

// Language of the dashboard (saved on the account, then the page reloads). Each language is named
// in itself, so the list reads the same whatever the current language.
export default function LanguageToggle({ variant = 'icon' }) {
  const lang = getLang();
  const change = e => setLang(e.target.value, { persist });
  if (variant === 'select') return (
    <select value={lang} onChange={change} aria-label="Langue du dashboard" translate="no"
      className="px-3 py-2 rounded-xl bg-overlay/4 border border-overlay/8 text-sm text-ink-1 outline-hidden focus:border-primary/50">
      {LANGS.map(l => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}
    </select>
  );
  return (
    <label translate="no" title={LANG_NAMES[lang]}
      className="relative inline-flex items-center gap-0.5 text-ink-4 hover:text-primary-light hover:bg-primary/10 focus-within:text-primary-light p-1.5 rounded-lg transition-all duration-150 shrink-0 cursor-pointer">
      <Languages size={13} aria-hidden="true" />
      <span className="text-[9px] font-bold" aria-hidden="true">{lang.toUpperCase()}</span>
      <select value={lang} onChange={change} aria-label="Langue du dashboard"
        className="absolute inset-0 opacity-0 cursor-pointer">
        {LANGS.map(l => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}
      </select>
    </label>
  );
}
