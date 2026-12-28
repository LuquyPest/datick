// Shared pieces of the settings pages (v11: split out of pages/Settings.jsx)
import React, { cloneElement, createContext, isValidElement, useContext, useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Check, ChevronDown, Loader2, HelpCircle, Settings2, ShieldCheck, Ticket, Hash, Sparkles, Plug, Archive, CalendarClock, Workflow, BellRing, LayoutGrid } from 'lucide-react';
import Switch from '../../components/Switch';
// What each ticket format does (Paramètres → Tickets)
export const TICKET_MODE_HINT = {
  auto: 'Un salon par ticket, avec des catégories « 2 », « 3 »… quand une catégorie est pleine. Quand le serveur atteint 500 salons, les nouveaux tickets deviennent des fils privés du salon choisi ci-contre.',
  channel: 'Un salon par ticket, avec des catégories « 2 », « 3 »… quand une catégorie est pleine. Quand le serveur atteint 500 salons, les nouveaux tickets sont refusés : le membre est prévenu et les fondateurs reçoivent un MP.',
  thread: 'Chaque ticket est un fil privé du salon choisi : aucune limite de salons. Le staff y est ajouté un par un (rôles support et comptes du dashboard) ; les statuts ne déplacent plus rien sur Discord.',
  database: 'Aucun salon ni fil sur Discord : les tickets ne vivent que dans le dashboard, où le staff répond. Les membres écrivent toujours au bot en MP (ou dans l\'espace membre) et reçoivent les réponses en MP. Les commandes du staff dans les salons de tickets ne servent plus.',
};

// v12: a block says what it is for under its title; the help of a field opens with its « ? »
// (it stays out of the way, and is no longer hidden behind the mouse alone)
const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// v22.0: on some pages the parts are read closed — each says where it stands — and opened one at a time.
// The one open is in the address (?partie=…), so that a link leads to it. A part opened once stays in the
// page when it closes: what was being typed in it is not lost.
//   changed: the settings to save · attention: what deserves a look here ({ part })
const Folds = createContext(null);
export function Folding({ on, changed, attention, children }) {
  const [params, setParams] = useSearchParams();
  const open = params.get('partie');
  const toggle = id => setParams(p => { const n = new URLSearchParams(p); if (open === id) n.delete('partie'); else n.set('partie', id); return n; }, { replace: true });
  return <Folds.Provider value={on ? { open, toggle, changed, attention } : null}>{children}</Folds.Provider>;
}
function Fold({ folds, id, title, description, summary, fields = [], icon: Icon, children }) {
  const shown = folds.open === id, [seen, setSeen] = useState(shown), box = useRef(null);
  if (shown && !seen) setSeen(true);
  // The part that was open closes above: the title of this one comes back into view
  useEffect(() => {
    if (!shown || !box.current) return;
    const { top } = box.current.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight - 160) box.current.scrollIntoView({ block: 'start' });
  }, [shown]);
  const dirty = fields.some(f => folds.changed.includes(f)), look = folds.attention.some(x => x.part === id);
  return (
    <section ref={box} aria-labelledby={`partie-${id}`} className="rounded-2xl border border-overlay/8 bg-surface-card scroll-mt-4">
      <h2>
        <button type="button" id={`partie-${id}`} onClick={() => folds.toggle(id)} aria-expanded={shown} aria-controls={`contenu-${id}`} className="flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left hover:bg-overlay/3">
          {Icon && <Icon size={18} className="shrink-0 text-primary-light" aria-hidden="true" />}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink-1">{title}</span>
            {summary && <span className="block text-xs font-normal text-ink-3 wrap-anywhere line-clamp-2">{summary}</span>}
          </span>
          {dirty && <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-400">Modifié</span>}
          {look && !dirty && <span className="inline-flex shrink-0 text-amber-400"><AlertTriangle size={16} aria-label="À regarder" role="img" /></span>}
          <ChevronDown size={17} className={`shrink-0 text-ink-3 transition-transform motion-reduce:transition-none ${shown ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h2>
      {(shown || seen) && <div id={`contenu-${id}`} hidden={!shown} className="space-y-4 border-t border-overlay/6 px-4 py-4">{description && <p className="max-w-prose text-sm text-ink-3">{description}</p>}{children}</div>}
    </section>
  );
}
// id, summary, fields, icon: used where the parts fold
export function Section({ title, description, children, id: part, summary, fields, icon }) {
  const folds = useContext(Folds);
  if (folds) return <Fold folds={folds} id={part || slug(title)} title={title} description={description} summary={summary} fields={fields} icon={icon}>{children}</Fold>;
  const id = `bloc-${slug(title)}`;
  return (
    <section id={id} data-settings-block={title} aria-labelledby={`${id}-t`} className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-4 scroll-mt-4">
      <div className="border-b border-overlay/6 pb-3">
        <h2 id={`${id}-t`} className="text-base font-semibold text-ink-1">{title}</h2>
        {description && <p className="text-sm text-ink-3 mt-1">{description}</p>}
      </div>
      {children}
    </section>
  );
}

// The « ? » next to a label: shows the explanation under it, and hides it again
export function HelpToggle({ open, onToggle, controls }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={controls} aria-label="Afficher l'explication" title="Afficher l'explication"
      className={`inline-flex items-center justify-center w-5 h-5 rounded-full shrink-0 transition-colors ${open ? 'bg-primary/15 text-primary-light' : 'text-ink-4 hover:text-ink-2 hover:bg-overlay/6'}`}>
      <HelpCircle size={14} aria-hidden="true" />
    </button>
  );
}

// A number between two bounds: what is typed is kept while it is typed, and only a right number is taken
export function NumberInput({ value, min = 0, max, onChange, className = NUM_INPUT, ...rest }) {
  const [typed, setTyped] = useState(null), uid = useId();
  const shown = typed ?? String(value ?? ''), n = Number(shown), good = shown.trim() !== '' && Number.isInteger(n) && n >= min && n <= max;
  return (
    <>
      <input type="number" inputMode="numeric" min={min} max={max} value={shown} {...rest} aria-invalid={!good || undefined} aria-describedby={[rest['aria-describedby'], !good && `${uid}-e`].filter(Boolean).join(' ') || undefined}
        onChange={e => { setTyped(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isInteger(v) && v >= min && v <= max) onChange(v); }} onBlur={() => setTyped(null)} className={className} />
      {!good && <p id={`${uid}-e`} role="alert" className="mt-1 text-xs text-red-400">{`De ${min} à ${max}`}</p>}
    </>
  );
}

// A lone input/select/textarea gets the label through its id; anything else is a labelled group
export function Field({ label, hint, children }) {
  const id = useId();
  const [help, setHelp] = useState(false);
  const single = isValidElement(children) && (['input', 'select', 'textarea'].includes(children.type) || children.type === NumberInput || (children.type === ChannelPicker || children.type === CategoryPicker) && !children.props.loading);
  return (
    <div>
      <div className="flex items-center gap-1.5 mb-1">
        <label id={`${id}-l`} htmlFor={single ? (children.props.id || id) : undefined} className="text-sm text-ink-2 font-medium" title={hint}>{label}</label>
        {hint && <HelpToggle open={help} onToggle={() => setHelp(h => !h)} controls={`${id}-h`} />}
      </div>
      {hint && help && <p id={`${id}-h`} className="text-xs text-ink-3 mb-2 max-w-prose">{hint}</p>}
      {single
        ? cloneElement(children, { id: children.props.id || id, 'aria-describedby': hint && help ? `${id}-h` : children.props['aria-describedby'] })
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

// A channel that is no longer in the list stays shown as such: before, it looked like « Désactivé »
const Lost = ({ value, list }) => (value && !list.some(x => x.id === value) ? <option value={value}>{`Introuvable dans la liste (${value})`}</option> : null);
export function ChannelPicker({ value, onChange, channels, loading, ...rest }) {
  if (loading) return <DiscordPickerSkeleton />;
  if (!channels.length) {
    return (
      <input type="text" value={value || ''} onChange={e => onChange(e.target.value || null)}
        placeholder="ID du salon Discord" className={BASE} {...rest} />
    );
  }
  return (
    <select value={value || ''} onChange={e => onChange(e.target.value || null)}
      className={BASE + " cursor-pointer"} {...rest}>
      <option value="">— Désactivé —</option>
      <Lost value={value} list={channels} />
      {channels.map(ch => (
        <option key={ch.id} value={ch.id} translate="no">#{ch.name}</option>
      ))}
    </select>
  );
}

export function CategoryPicker({ value, onChange, categories, loading, ...rest }) {
  if (loading) return <DiscordPickerSkeleton />;
  if (!categories.length) {
    return (
      <input type="text" value={value || ''} onChange={e => onChange(e.target.value || null)}
        placeholder="ID de la catégorie Discord" className={BASE} {...rest} />
    );
  }
  return (
    <select value={value || ''} onChange={e => onChange(e.target.value || null)}
      className={BASE + " cursor-pointer"} {...rest}>
      <option value="">— Aucune —</option>
      <Lost value={value} list={categories} />
      {categories.map(cat => (
        <option key={cat.id} value={cat.id} translate="no">{cat.name}</option>
      ))}
    </select>
  );
}

// An on/off setting: a real switch (role « switch »), the state written next to it, its help on « ? »
export function FeatureToggle({ label, hint, checked, onChange, children }) {
  const on = !!checked;
  const id = useId();
  const [help, setHelp] = useState(false);
  return (
    <div className="py-3 border-b border-overlay/4 last:border-0">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0 flex items-center gap-1.5">
          <p id={`${id}-l`} className="text-sm text-ink-1 font-medium" title={hint}>{label}</p>
          {hint && <HelpToggle open={help} onToggle={() => setHelp(h => !h)} controls={`${id}-h`} />}
        </div>
        <span className={`text-xs ${on ? 'text-emerald-400' : 'text-ink-4'}`} aria-hidden="true">{on ? 'Activé' : 'Désactivé'}</span>
        <Switch checked={on} onChange={onChange} aria-labelledby={`${id}-l`} />
      </div>
      {hint && help && <p id={`${id}-h`} className="text-xs text-ink-3 mt-1.5 max-w-prose">{hint}</p>}
      {on && children && <div className="mt-2">{children}</div>}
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
