import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api';
import DataList from '../../components/DataList';
import { contractBalance } from '../../components/ContractsPanel';
import { withIcon } from '../../utils/assets';
import { fmtDay } from '../../utils/format';

// Parc → Licences et contrats (v19.4): every licence with its seats, its end and its cost, and the
// contracts of every organisation, one list at a time
const STATE = { active: 'En cours', upcoming: 'À venir', ended: 'Terminé' };
const KIND = { hours: 'Forfait d\'heures', tickets: 'Nombre de tickets', unlimited: 'Illimité' };
const over = a => a.seatsUsed > a.seats;
const Bar = ({ percent, tone }) => <span aria-hidden="true" className="block h-1 w-24 overflow-hidden rounded-full bg-overlay/10"><span className={`block h-full ${tone}`} style={{ width: `${Math.min(100, percent)}%` }} /></span>;
const toneOf = p => (p > 100 ? 'bg-red-500' : p >= 80 ? 'bg-amber-500' : 'bg-emerald-500');
const LICENCES = [
  { id: 'name', label: 'Licence', text: a => a.name, render: a => <span translate="no">{withIcon(a)}</span> },
  { id: 'seats', label: 'Sièges', text: a => `${a.seatsUsed}/${a.seats}`, sort: a => a.seatsUsed / a.seats, render: a => <span className="block space-y-1"><span className={over(a) ? 'text-red-400' : undefined}>{`${a.seatsUsed} utilisé(s) sur ${a.seats}`}</span><Bar percent={(100 * a.seatsUsed) / a.seats} tone={toneOf((100 * a.seatsUsed) / a.seats)} /></span> },
  { id: 'ends', label: 'Échéance', text: a => a.licenceExpiresOn || '', render: a => a.licenceExpiresOn && fmtDay(a.licenceExpiresOn) },
  { id: 'cost', label: 'Coût', text: a => (a.cost ?? '') === '' ? '' : String(a.cost), sort: a => a.cost },
  { id: 'unused', label: 'Coût des sièges libres', text: a => (a.cost ? String(Math.round((100 * a.cost * Math.max(0, a.seats - a.seatsUsed)) / a.seats) / 100) : ''), sort: a => (a.cost || 0) * Math.max(0, a.seats - a.seatsUsed) / a.seats, off: true },
  { id: 'organization', label: 'Organisation', text: a => a.ownerOrgName || '', render: a => a.ownerOrgName && <span translate="no">{a.ownerOrgName}</span> },
  { id: 'type', label: 'Type', text: a => a.typeName || '', render: a => <span translate="no">{a.typeName}</span>, off: true },
];
const LICENCE_FILTERS = [{ id: 'sieges', label: 'Sièges', options: [{ value: 'trop', label: 'Dépassés' }, { value: 'libres', label: 'Il en reste' }], match: (a, v) => (v === 'trop' ? over(a) : a.seatsUsed < a.seats) }];
const CONTRACTS = [
  { id: 'name', label: 'Contrat', text: c => c.name, render: c => <span translate="no">{c.name}</span> },
  { id: 'organization', label: 'Organisation', text: c => c.organizationName || '', render: c => <span translate="no">{c.organizationName}</span> },
  { id: 'state', label: 'État', text: c => STATE[c.state] },
  { id: 'kind', label: 'Type', text: c => KIND[c.kind], off: true },
  { id: 'balance', label: 'Consommé', text: c => (c.percent === null ? '' : `${c.percent} %`), sort: c => c.percent, render: c => <span className="block space-y-1"><span>{contractBalance(c)}</span>{c.percent !== null && <Bar percent={c.percent} tone={toneOf(c.percent)} />}</span> },
  { id: 'ends', label: 'Fin', text: c => c.endsOn || '', render: c => (c.endsOn ? <><span className="tabular-nums">{fmtDay(c.endsOn)}</span>{c.autoRenew && <span className="block text-ink-3">Renouvelé à la fin</span>}</> : <span className="text-ink-3">Sans fin</span>) },
];
const CONTRACT_FILTERS = [{ id: 'etat', label: 'État', options: Object.entries(STATE).map(([value, label]) => ({ value, label })), match: (c, v) => c.state === v }];
const TAB = on => `px-3 py-2 rounded-lg text-xs border ${on ? 'border-primary/50 bg-primary/10 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`;

export default function Licences() {
  const [params] = useSearchParams(), contracts = params.get('quoi') === 'contrats';
  const [data, setData] = useState(null);
  useEffect(() => { api.get('/assets/licences').then(r => setData({ licences: r.data.licences || [], contracts: r.data.contracts || [] })).catch(() => setData({ licences: [], contracts: [] })); }, []);
  const rows = data && (contracts ? data.contracts : data.licences);
  return (
    <div className="space-y-4">
      <nav aria-label="Licences ou contrats" className="flex flex-wrap gap-1.5">
        <Link to="/parc?vue=licences" aria-current={!contracts ? 'true' : undefined} className={TAB(!contracts)}><span>Licences</span>{data && <> <span className="tabular-nums">{data.licences.length}</span></>}</Link>
        <Link to="/parc?vue=licences&quoi=contrats" aria-current={contracts ? 'true' : undefined} className={TAB(contracts)}><span>Contrats</span>{data && <> <span className="tabular-nums">{data.contracts.length}</span></>}</Link>
      </nav>
      {contracts ? <DataList key="contracts" id="contracts" label="Contrats" rows={rows} columns={CONTRACTS} filters={CONTRACT_FILTERS} href={c => `/organisations/${c.organizationId}`} defaultSort="ends:asc" empty="Aucun contrat. Ils se créent sur la page d'une organisation, onglet « Contrats »." />
        : <DataList key="licences" id="licences" label="Licences" rows={rows} columns={LICENCES} filters={LICENCE_FILTERS} href={a => `/parc/${a.id}?onglet=garantie`} defaultSort="ends:asc" empty="Aucune licence. Un élément devient une licence quand il a un nombre de sièges." />}
    </div>
  );
}
