import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Building2, CalendarClock, Gauge, Leaf, MessageCircle, Plus, Reply, Siren, Table2, Tag, Users } from 'lucide-react';
import { SECONDARY } from '../../components/RecordPage';
import { CALENDARS, FAMILIES, TEMPLATES } from '../../components/sla/templates';

// Réglages → SLA et horaires → Modèles (v19.0): what one wants to hold, then the objective, the table or the
// calendar already written. Nothing exists before it is saved.
const ICONS = { table: Table2, gauge: Gauge, leaf: Leaf, siren: Siren, building: Building2, message: MessageCircle, tag: Tag, reply: Reply, users: Users, calendar: CalendarClock };
const GROUPS = [...FAMILIES.map(([id, label]) => [`modeles-${id}`, label, TEMPLATES.filter(x => x.family === id).map(x => ({ ...x, to: x.href || `/reglages/objectifs-sla/nouveau?modele=${x.id}` }))]),
  ['horaires-prets', 'Les horaires', CALENDARS.map(x => ({ ...x, icon: 'calendar', to: `/reglages/horaires/nouveau?modele=${x.id}` }))]];

export default function SlaTemplates() {
  const { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }); }, [hash]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <p className="flex-1 min-w-60 max-w-3xl text-sm text-ink-3">Choisis ce que tu veux tenir. Datick écrit les délais, l'escalade et les critères : tu ajustes, tu essaies sur un ticket, puis tu enregistres. Rien n'est créé avant.</p>
        <Link to="/reglages/objectifs-sla/nouveau" className={SECONDARY}><Plus size={13} aria-hidden="true" />Partir de zéro</Link>
      </div>
      {GROUPS.map(([id, label, list]) => (
        <section key={id} aria-labelledby={id} className="space-y-3">
          <h2 id={id} className="text-sm font-semibold text-ink-1 scroll-mt-6">{label}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map(x => {
              const Icon = ICONS[x.icon];
              return (
                <li key={x.id}>
                  <Link to={x.to} className="h-full flex gap-3.5 rounded-2xl border border-overlay/6 bg-surface-card p-4 hover:border-overlay/20">
                    <Icon size={19} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
                    <span><span className="block text-sm font-semibold text-ink-1">{x.title}</span>{' '}<span className="block mt-1 text-xs text-ink-3">{x.text}</span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
