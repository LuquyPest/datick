import React from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import DataList from '../../components/DataList';
import { PRIMARY } from '../../components/RecordPage';
import { fmtDate } from '../../utils/format';
import { SHARING, issuesOf } from '../../components/boards/blocks';
import { Header, Shared } from '../../components/boards/parts';

export const State = ({ b }) => { const n = issuesOf(b); return n.length ? <span className="inline-block rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-400" title={n.join(' ')}>À corriger</span> : null; };
export const Named = ({ b }) => <span className="block"><span translate="no">{b.name}</span>{b.description && <span className="block text-xs font-normal text-ink-3" translate="no">{b.description}</span>}</span>;
const FILTERS = [
  { id: 'qui', label: 'À qui', options: [{ value: 'moi', label: 'Les miens' }, { value: 'autres', label: 'Partagés avec moi' }], match: (b, v) => b.mine === (v === 'moi') },
  { id: 'etat', label: 'État', options: [{ value: 'corriger', label: 'À corriger' }], match: b => issuesOf(b).length > 0 },
];
export default function BoardList({ ctx, boards }) {
  const columns = [
    { id: 'name', label: 'Nom', text: b => `${b.name} ${b.description || ''}`, render: b => <Named b={b} /> },
    { id: 'sharing', label: 'Partage', text: b => SHARING[b.sharing], render: b => <Shared b={b} ctx={ctx} /> },
    { id: 'blocks', label: 'Blocs', text: b => String(b.widgets.length), sort: b => b.widgets.length },
    { id: 'updated', label: 'Modifié', text: b => (b.updatedAt ? fmtDate(b.updatedAt) : ''), sort: b => b.updatedAt || '' },
    { id: 'state', label: 'État', text: b => issuesOf(b).join(' '), render: b => <State b={b} /> },
  ];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header><Link to="/tableaux/modeles" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau tableau</Link></Header>
      <DataList id="boards" label="Tableaux de bord" rows={boards} columns={columns} filters={FILTERS} href={b => `/tableaux/${b.id}`} defaultSort="name:asc" csv={false} searchLabel="Chercher un tableau"
        empty={<><span>Aucun tableau pour le moment.</span>{' '}<Link to="/tableaux/modeles" className="text-primary-light underline">En créer un</Link></>} />
    </div>
  );
}
