import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import api from '../../api';
import DataList from '../../components/DataList';
import ViewTabs from '../../components/ViewTabs';
import { PRIMARY } from '../../components/RecordPage';
import { KIND_LABELS, contractBalance } from '../../components/contracts/ContractForm';
import { Bar, Pills, STATE, day } from './shared';

// Clients → Contrats (v23.4, /api/contracts): the contracts of every organisation, sorted by what waits for
// someone. The view is in the address (?vue=…), with the search and the filters
const VIEWS = [
  ['', 'En cours', c => c.state === 'active'], ['a-venir', 'À venir', c => c.state === 'upcoming'], ['bientot-finis', 'Bientôt finis', c => c.flags.includes('ending')],
  ['presque-epuises', 'Presque épuisés', c => c.flags.includes('low')], ['depasses', 'Dépassés', c => c.flags.includes('over')], ['termines', 'Terminés', c => c.state === 'ended'], ['tous', 'Tous', () => true],
];
const EMPTY = {
  '': 'Aucun contrat en cours.', 'a-venir': 'Aucun contrat à venir.', 'bientot-finis': 'Aucun contrat ne finit bientôt sans suite prévue.', 'presque-epuises': 'Aucun contrat n\'approche de son forfait.', depasses: 'Aucun contrat ne dépasse son forfait.', termines: 'Aucun contrat terminé.',
  tous: 'Aucun contrat. Un contrat dit ce qui est promis à une organisation : un forfait d\'heures, un nombre de tickets, ou une assistance illimitée.',
};
const COLUMNS = [
  { id: 'name', label: 'Contrat', text: c => c.name, render: c => <span translate="no">{c.name}</span> },
  { id: 'organization', label: 'Organisation', text: c => c.organizationName || '', render: c => <Link to={`/organisations/${c.organizationId}`} translate="no" className="wrap-anywhere hover:text-primary-light">{c.organizationName}</Link> },
  { id: 'state', label: 'État', text: c => STATE[c.state][0], render: c => <Pills c={c} /> },
  { id: 'kind', label: 'Type', text: c => KIND_LABELS[c.kind], off: true },
  { id: 'balance', label: 'Consommé', text: c => (c.percent === null ? '' : `${c.percent} %`), sort: c => c.percent, render: c => <span className="inline-block space-y-1 text-left"><span className="block">{contractBalance(c)}</span>{c.percent !== null && <Bar c={c} />}</span> },
  { id: 'starts', label: 'Début', text: c => c.startsOn, render: c => <span className="tabular-nums">{day(c.startsOn)}</span>, off: true },
  { id: 'ends', label: 'Fin', text: c => c.endsOn || '', render: c => (c.endsOn ? <span className="inline-block"><span className="tabular-nums">{day(c.endsOn)}</span>{c.nextId ? <span className="block text-ink-3">Déjà renouvelé</span> : c.autoRenew ? <span className="block text-ink-3">Renouvelé à la fin</span> : c.daysLeft !== null && c.daysLeft <= 60 && <span className="block text-ink-3">{`dans ${c.daysLeft} jour(s)`}</span>}</span> : <span className="text-ink-3">Sans fin</span>) },
];

export default function Contracts() {
  const [params] = useSearchParams(), [data, setData] = useState(null);
  useEffect(() => { api.get('/contracts').then(r => setData(Array.isArray(r.data?.contracts) ? r.data : false)).catch(() => setData(false)); }, []);
  const [id, label, match] = VIEWS.find(([v]) => v === (params.get('vue') || '')) || VIEWS[0], all = data?.contracts;
  const rows = useMemo(() => all && all.filter(match), [all, match]);
  const filters = useMemo(() => [
    { id: 'organisation', label: 'Organisation', options: [...new Map((all || []).map(c => [String(c.organizationId), c.organizationName]))].sort((a, b) => a[1].localeCompare(b[1])).map(([value, l]) => ({ value, label: l })), match: (c, v) => String(c.organizationId) === v },
    { id: 'type', label: 'Type', options: Object.entries(KIND_LABELS).map(([value, l]) => ({ value, label: l })), match: (c, v) => c.kind === v },
  ], [all]);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-xl font-bold text-ink-1">Contrats</h1><p className="text-sm text-ink-3">Ce qui est promis à chaque organisation, et ce qui en est consommé.</p></div>
        {data?.manage && <Link to="/contrats/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau contrat</Link>}
      </div>
      <ViewTabs label="Vues des contrats" path="/contrats" current={id} views={VIEWS.map(([v, l, f]) => [v, l, all ? all.filter(f).length : null])} />
      {data === false ? <p role="alert" className="text-sm text-ink-3">Indisponible.</p>
        : <DataList key={id} id="contracts" label={label} rows={rows} columns={COLUMNS} filters={filters} href={c => `/contrats/${c.id}`} defaultSort={id === 'termines' ? 'ends:desc' : 'ends:asc'} searchLabel="Rechercher un contrat" empty={EMPTY[id]} />}
    </div>
  );
}
