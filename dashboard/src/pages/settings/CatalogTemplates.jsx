import React from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { SECONDARY } from '../../components/RecordPage';
import { RECURRING, SERVICES, TASKS } from '../../components/catalog/templates';

// Réglages → Catalogue et formulaires → Modèles (v19.2)
const FAMILIES = [
  ['services', 'Services du catalogue', SERVICES, '/reglages/catalogue/nouveau', 'Service vide'],
  ['taches', 'Modèles de tâches', TASKS, '/reglages/modeles-taches/nouveau', 'Modèle vide'],
  ['recurrents', 'Tickets récurrents', RECURRING, '/reglages/recurrents/nouveau', 'Ticket récurrent vide'],
];
export default function CatalogTemplates() {
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-ink-3">Choisis ce que tu veux proposer. Le formulaire, l'accord et le délai sont déjà écrits : tu les changes comme tu veux. Rien n'est créé avant l'enregistrement, et aucun demandeur ne voit un service avant sa publication.</p>
      {FAMILIES.map(([id, label, list, to, blank]) => (
        <section key={id} aria-labelledby={`modeles-${id}`} className="space-y-3">
          <div className="flex flex-wrap items-center gap-3"><h2 id={`modeles-${id}`} className="flex-1 text-sm font-semibold text-ink-1">{label}</h2><Link to={to} className={SECONDARY}><Plus size={13} aria-hidden="true" />{blank}</Link></div>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map(x => (
              <li key={x.id}><Link to={`${to}?modele=${x.id}`} className="h-full flex gap-3.5 rounded-2xl border border-overlay/6 bg-surface-card p-4 hover:border-overlay/20">
                <span aria-hidden="true" className="shrink-0 text-lg leading-6">{x.icon}</span>
                <span><span className="block text-sm font-semibold text-ink-1">{x.title}</span>{' '}<span className="block mt-1 text-xs text-ink-3">{x.text}</span></span>
              </Link></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
