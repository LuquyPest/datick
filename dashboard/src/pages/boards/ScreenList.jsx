import React from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, Monitor, Siren, Users } from 'lucide-react';
import DataList from '../../components/DataList';
import { SECONDARY } from '../../components/RecordPage';
import { SHARING, issuesOf } from '../../components/boards/blocks';
import { Header, Shared } from '../../components/boards/parts';
import { Named, State } from './BoardList';

// The wall screens of the space (v21.4): each one opens its settings; the wall itself is /noc?ecran=
const STARTS = [
  ['support', Monitor, 'Tout le support', 'L\'affichage habituel, à régler : blocs, seuils, taille du texte.', () => true],
  ['equipes', Users, 'Une équipe après l\'autre', 'Une vue par équipe, qui tourne toutes les 30 secondes.', ctx => ctx.teams.length > 0],
  ['urgences', Siren, 'Alertes seulement', 'Les retards, les urgences et les incidents, en très grand.', () => true],
  ['tableaux', LayoutGrid, 'Mes tableaux', 'Tes tableaux de bord, l\'un après l\'autre.', (ctx, boards) => boards.length > 0],
];
export default function ScreenList({ ctx, boards, screens }) {
  const columns = [
    { id: 'name', label: 'Nom', text: s => `${s.name} ${s.description || ''}`, render: s => <Named b={s} /> },
    { id: 'views', label: 'Vues', text: s => String(s.settings.views.length), sort: s => s.settings.views.length },
    { id: 'sharing', label: 'Partage', text: s => SHARING[s.sharing], render: s => <Shared b={s} ctx={ctx} /> },
    { id: 'state', label: 'État', text: s => issuesOf(s).join(' '), render: s => <State b={s} /> },
    { id: 'show', label: 'Écran', sort: false, text: () => '', render: s => <a href={`/noc?ecran=${s.id}`} className="text-primary-light hover:underline py-1">Afficher</a> },
  ];
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <Header><Link to="/noc" className={SECONDARY}><Monitor size={13} aria-hidden="true" />Affichage par défaut</Link></Header>
      {screens.length > 0 && <DataList id="screens" label="Écrans muraux" rows={screens} columns={columns} href={s => (s.mine ? `/tableaux/ecrans/${s.id}` : `/noc?ecran=${s.id}`)} defaultSort="name:asc" csv={false} searchLabel="Chercher un écran" />}
      <section aria-labelledby="departs" className="space-y-3">
        <div><h2 id="departs" className="text-base font-semibold text-ink-1">Nouvel écran</h2><p className="text-xs text-ink-3">Un écran accroché au bureau, lisible de loin. Ouvre son adresse sur l'écran, puis passe en plein écran.</p></div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {STARTS.filter(s => s[4](ctx, boards)).map(([id, Icon, title, text]) => (
            <li key={id}><Link to={`/tableaux/ecrans/nouveau?modele=${id}`} className="flex h-full gap-3 rounded-2xl border border-overlay/6 bg-surface-card p-4 hover:border-primary/40">
              <Icon size={18} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" /><span className="min-w-0"><span className="block text-sm font-semibold text-ink-1">{title}</span><span className="block text-xs text-ink-3">{text}</span></span></Link></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
