import React from 'react';
import { Link } from 'react-router-dom';
import { Building2, Flame, Siren, Smile, SquarePlus, Sun, Users } from 'lucide-react';
import { TEMPLATES } from '../../components/boards/templates';
import { ownTitle } from '../../components/boards/blocks';
import { Header } from '../../components/boards/parts';

const ICONS = { sun: Sun, users: Users, building: Building2, flame: Flame, smile: Smile, siren: Siren };
const same = s => s;
export function Cards({ ctx }) {
  // What asks for a team or a client is only offered when the space has one
  const shown = TEMPLATES.filter(t => !t.ask || !ctx.ready || (t.ask === 'team' ? ctx.teams : ctx.orgs).length > 0);
  const card = (to, Icon, title, text, holds) => (
    <li key={to} className="min-w-0"><Link to={to} className="flex h-full gap-3 rounded-2xl border border-overlay/6 bg-surface-card p-4 hover:border-primary/40">
      <Icon size={18} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
      <span className="min-w-0"><span className="block text-sm font-semibold text-ink-1">{title}</span><span className="block text-xs text-ink-2">{text}</span>
        {holds && <span className="mt-2 flex flex-wrap gap-1">{holds.map((h, i) => <span key={i} className="rounded-md bg-overlay/6 px-1.5 py-0.5 text-[11px] text-ink-3">{h}</span>)}</span>}</span>
    </Link></li>
  );
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {shown.map(t => card(`/tableaux/nouveau?modele=${t.id}`, ICONS[t.icon], t.title, t.text, [...new Set(t.blocks(same).map(ownTitle))]))}
      {card('/tableaux/nouveau', SquarePlus, 'Partir d\'un tableau vide', 'Ajoute les blocs un par un.')}
    </ul>
  );
}
export default function BoardTemplates({ ctx }) {
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header />
      <div><h2 className="text-base font-semibold text-ink-1">Nouveau tableau</h2><p className="text-xs text-ink-3">Choisis un départ. Il s'ouvre avec tes vrais chiffres, et rien n'est créé avant l'enregistrement.</p></div>
      <Cards ctx={ctx} />
    </div>
  );
}
