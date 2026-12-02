// Shared pieces of the settings pages (v11: split out of pages/Settings.jsx)
import React, { cloneElement, isValidElement, useId, useRef } from 'react';
import { Check, Loader2, ToggleLeft, ToggleRight, Settings2, ShieldCheck, Ticket, Hash, Sparkles, Plug, Archive, CalendarClock, Workflow, BellRing, LayoutGrid } from 'lucide-react';
// What each ticket format does (Paramètres → Tickets)
export const TICKET_MODE_HINT = {
  auto: 'Un salon par ticket, avec des catégories « 2 », « 3 »… quand une catégorie est pleine. Quand le serveur atteint 500 salons, les nouveaux tickets deviennent des fils privés du salon choisi ci-contre.',
  channel: 'Un salon par ticket, avec des catégories « 2 », « 3 »… quand une catégorie est pleine. Quand le serveur atteint 500 salons, les nouveaux tickets sont refusés : le membre est prévenu et les fondateurs reçoivent un MP.',
  thread: 'Chaque ticket est un fil privé du salon choisi : aucune limite de salons. Le staff y est ajouté un par un (rôles support et comptes du dashboard) ; les étapes ne déplacent plus rien sur Discord.',
  database: 'Aucun salon ni fil sur Discord : les tickets ne vivent que dans le dashboard, où le staff répond. Les membres écrivent toujours au bot en MP (ou dans l\'espace membre) et reçoivent les réponses en MP. Les commandes du staff dans les salons de tickets ne servent plus.',
};

// `description` / `hint`: shown on hover only, the page stays free of explanatory text
export function Section({ title, description, children }) {
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-4">
      <div className="border-b border-overlay/6 pb-3">
        <h2 className="text-sm font-semibold text-ink-2" title={description}>{title}</h2>
      </div>
      {children}
    </div>
  );
}

// A lone input/select/textarea gets the label through its id; anything else is a labelled group
export function Field({ label, hint, children }) {
  const id = useId();
  const single = isValidElement(children) && ['input', 'select', 'textarea'].includes(children.type);
  return (
    <div>
      <label id={`${id}-l`} htmlFor={single ? (children.props.id || id) : undefined} className="text-sm text-ink-2 font-medium block mb-1" title={hint}>{label}</label>
      {single
        ? (children.props.id ? children : cloneElement(children, { id }))
        : <div role="group" aria-labelledby={`${id}-l`}>{children}</div>}
    </div>
  );
}

export const BASE = "w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary transition-colors";
export const NUM_INPUT = BASE + " w-32";

export function DiscordPickerSkeleton() {
  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-surface border border-overlay/8">
      <Loader2 size={12} className="animate-spin text-ink-4 shrink-0" />
      <span className="text-xs text-ink-4">Chargement…</span>
    </div>
  );
}

export function ChannelPicker({ value, onChange, channels, loading }) {
  if (loading) return <DiscordPickerSkeleton />;
  if (!channels.length) {
    return (
      <input type="text" value={value || ''} onChange={e => onChange(e.target.value || null)}
        placeholder="ID du salon Discord" className={BASE} />
    );
  }
  return (
    <select value={value || ''} onChange={e => onChange(e.target.value || null)}
      className={BASE + " cursor-pointer"}>
      <option value="">— Désactivé —</option>
      {channels.map(ch => (
        <option key={ch.id} value={ch.id}>#{ch.name}</option>
      ))}
    </select>
  );
}

export function CategoryPicker({ value, onChange, categories, loading }) {
  if (loading) return <DiscordPickerSkeleton />;
  if (!categories.length) {
    return (
      <input type="text" value={value || ''} onChange={e => onChange(e.target.value || null)}
        placeholder="ID de la catégorie Discord" className={BASE} />
    );
  }
  return (
    <select value={value || ''} onChange={e => onChange(e.target.value || null)}
      className={BASE + " cursor-pointer"}>
      <option value="">— Aucune —</option>
      {categories.map(cat => (
        <option key={cat.id} value={cat.id}>{cat.name}</option>
      ))}
    </select>
  );
}

export function FeatureToggle({ label, hint, checked, onChange, children }) {
  const on = !!checked;
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-overlay/4 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm text-ink-2 font-medium" title={hint}>{label}</p>
        {on && children && <div className="mt-2">{children}</div>}
      </div>
      <button
        type="button"
        onClick={() => onChange(!on)}
        className={`shrink-0 mt-0.5 transition-colors ${on ? 'text-primary-light' : 'text-ink-4 hover:text-ink-3'}`}
        title={on ? 'Désactiver' : 'Activer'}
      >
        {on ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
      </button>
    </div>
  );
}

export function RoleMultiPicker({ value, onChange, roles, loading }) {
  const selected = value || [];
  const toggle = (id) => {
    onChange(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);
  };

  if (loading) return <DiscordPickerSkeleton />;
  if (!roles.length) return (
    <p className="text-xs text-ink-4 italic py-2">Bot Discord non disponible — rôles non chargés</p>
  );
  return (
    <div className="space-y-1 max-h-52 overflow-y-auto pr-1">
      {roles.map(role => (
        <button key={role.id} type="button" onClick={() => toggle(role.id)}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-all
                     ${selected.includes(role.id)
                       ? 'bg-primary/10 border border-primary/20 text-ink-1'
                       : 'text-ink-3 hover:bg-overlay/4 border border-transparent'}`}>
          {selected.includes(role.id)
            ? <Check size={12} className="text-primary-light shrink-0" />
            : <div className="w-3 h-3 rounded-sm border border-overlay/15 shrink-0" />
          }
          <span className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: role.color && role.color !== '#000000' ? role.color : '#6366f1' }} />
          <span className="truncate">{role.name}</span>
        </button>
      ))}
    </div>
  );
}

// Tabs of the page; the current one is kept in the address (?tab=) so a link can open it directly
export const TABS = [
  { id: 'general',       label: 'Général',            icon: Settings2 },
  { id: 'acces',         label: 'Accès et sécurité',  icon: ShieldCheck },
  { id: 'tickets',       label: 'Tickets',            icon: Ticket },
  { id: 'horaires',      label: 'Horaires',           icon: CalendarClock },
  { id: 'catalogue',     label: 'Catalogue',          icon: LayoutGrid },
  { id: 'regles',        label: 'Règles',             icon: Workflow },
  { id: 'notifications', label: 'Notifications',      icon: BellRing },
  { id: 'salons',        label: 'Salons',             icon: Hash, discord: true },
  { id: 'fonctions',     label: 'Fonctionnalités',    icon: Sparkles },
  { id: 'integrations',  label: 'Intégrations',       icon: Plug },
  { id: 'sauvegarde',    label: 'Sauvegarde',         icon: Archive },
];

// Accessible tab list: arrow keys, Home / End, roving focus
export function TabList({ tabs: TABS, current, onChange }) {
  const refs = useRef({});
  const move = (e, i) => {
    const n = TABS.length;
    const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (next === null) return;
    e.preventDefault();
    onChange(TABS[next].id);
    refs.current[TABS[next].id]?.focus();
  };
  return (
    <div role="tablist" aria-label="Catégories de paramètres" className="flex gap-1 overflow-x-auto border-b border-overlay/6 -mx-1 px-1">
      {TABS.map((t, i) => {
        const Icon = t.icon;
        const active = t.id === current;
        return (
          <button key={t.id} ref={el => { refs.current[t.id] = el; }} role="tab" type="button" id={`tab-${t.id}`}
            aria-selected={active} aria-controls={`panel-${t.id}`} tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)} onKeyDown={e => move(e, i)}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${active ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>
            <Icon size={14} aria-hidden="true" />{t.label}
          </button>
        );
      })}
    </div>
  );
}

// only (v10, pages/SettingsHub.jsx): one tab as a page of Réglages, without the title nor the tab list
