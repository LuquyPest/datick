import React from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CircleCheck, Clock, Flag, GitFork, Lock, Plus, Repeat, Star, Users } from 'lucide-react';
import { SECONDARY } from '../../components/RecordPage';
import { FAMILIES, TEMPLATES } from '../../components/rules/templates';

// Réglages → Automatisations → Modèles (v18.2): what one wants to obtain, then the rule already written
const ICONS = { users: Users, flag: Flag, star: Star, clock: Clock, bell: BellRing, lock: Lock, split: GitFork, check: CircleCheck, repeat: Repeat };

export default function RuleTemplates() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <p className="flex-1 min-w-60 max-w-3xl text-sm text-ink-3">Choisis ce que tu veux obtenir. Datick écrit la règle, il ne reste que les cartes « À compléter » : l'équipe, la personne, le délai. Rien n'est créé avant l'enregistrement, et rien ne s'applique avant l'activation.</p>
        <Link to="/reglages/regles/nouvelle" className={SECONDARY}><Plus size={13} aria-hidden="true" />Partir de zéro</Link>
      </div>
      {FAMILIES.map(([family, label]) => (
        <section key={family} aria-labelledby={`modeles-${family}`} className="space-y-3">
          <h2 id={`modeles-${family}`} className="text-sm font-semibold text-ink-1">{label}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {TEMPLATES.filter(x => x.family === family).map(x => {
              const Icon = ICONS[x.icon];
              return (
                <li key={x.id}>
                  <Link to={x.href || `/reglages/regles/nouvelle?modele=${x.id}`} className="h-full flex gap-3.5 rounded-2xl border border-overlay/6 bg-surface-card p-4 hover:border-overlay/20">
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
