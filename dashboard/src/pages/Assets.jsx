import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Loader2, Plus, QrCode } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import { LoansOverview } from '../components/AssetLoans';
import { AssetSources } from '../components/AssetSources';
import { Consumables } from '../components/Consumables';
import DataList from '../components/DataList';
import ObjectPicker, { INPUT, searchPeople } from '../components/ObjectPicker';
import { PRIMARY } from '../components/RecordPage';
import { ASSET_STATUS, STATUS_OPTIONS, lifecycleBadges, nextEnd, printLabels, withIcon } from '../utils/assets';
import { fmtDate, fmtDay } from '../utils/format';
import Attention, { AttentionStrip } from './parc/Attention';
import { BulkDate, BulkRepair, BulkRetire } from './parc/Gestures';
import Import from './parc/Import';
import Licences from './parc/Licences';
import Start from './parc/Start';
import AssetRecord, { AssetStatus } from './parc/AssetRecord';
import NewAsset from './parc/NewAsset';
import TypesEditor from './parc/TypesEditor';

// Parc (v7, utils/assets.js): the elements of the space (computers, servers, software, licences,
// services…). v15.3: a list and a page, like the tickets; loans, consumables, sources, types and CSV
// each have their own view (?vue=…). The module is turned off in the settings.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); };

function PlaceBox({ go }) {
  const [v, setV] = useState('');
  return (
    <form className="space-y-1.5" onSubmit={e => { e.preventDefault(); go(v.trim()); }}>
      <input value={v} onChange={e => setV(e.target.value)} maxLength={200} placeholder="Bâtiment, bureau…" aria-label="Nouveau lieu" className={INPUT} />
      <button type="submit" disabled={!v.trim()} className={PRIMARY}>Changer le lieu</button>
    </form>
  );
}

const COLUMNS = [
  { id: 'name', label: 'Élément', text: a => a.name, render: a => <span translate="no">{withIcon(a)}</span> },
  { id: 'type', label: 'Type', text: a => a.typeName || '', render: a => <span translate="no">{a.typeName}</span> },
  { id: 'status', label: 'Statut', text: a => ASSET_STATUS[a.status], render: a => <AssetStatus of={a.status} /> },
  { id: 'owner', label: 'Entre les mains de', text: a => a.loan?.person || a.ownerContactName || '', render: a => (a.loan ? <><span translate="no">{a.loan.person}</span> <span className={`whitespace-nowrap ${a.loan.late ? 'text-red-400' : 'text-ink-3'}`}>{`jusqu'au ${fmtDay(a.loan.dueOn)}`}</span></> : a.ownerContactName && <span translate="no">{a.ownerContactName}</span>) },
  { id: 'organization', label: 'Organisation', text: a => a.ownerOrgName || '', render: a => a.ownerOrgName && <span translate="no">{a.ownerOrgName}</span> },
  { id: 'location', label: 'Lieu', text: a => a.location || '', render: a => a.location && <span translate="no">{a.location}</span> },
  { id: 'serial', label: 'N° de série', text: a => a.serial || '', render: a => a.serial && <span translate="no" className="font-mono">{a.serial}</span> },
  { id: 'ends', label: 'Échéance', text: a => nextEnd(a), render: a => { const b = a.status === 'retired' ? [] : lifecycleBadges(a); return b.length ? <span className="text-amber-400">{b.map(x => <span key={x} className="block">{x}</span>)}</span> : nextEnd(a) && fmtDay(nextEnd(a)); } },
  { id: 'cost', label: 'Coût', text: a => (a.cost ?? '') === '' ? '' : String(a.cost), off: true },
  { id: 'updated', label: 'Modifié le', text: a => (a.updatedAt ? fmtDate(a.updatedAt) : ''), off: true },
  { id: 'number', label: 'Numéro', text: a => `#${a.id}`, off: true },
];
// The filters of the address → those of the server
const query = ({ q, filters: f }) => ({ q: q || undefined, type: f.type, status: f.statut, organization: f.organisation, contact: f.personne, expiring: f.expire && '1', unseen: f.vu && '1', import: f.import });

function Elements({ types, orgs, can, turn, onChanged }) {
  const canWrite = can('reply_ticket');
  const remote = useMemo(() => ({ key: turn, load: v => { const [sort, dir] = v.sort.split(':'); return api.get('/assets', { params: { ...query(v), sort, dir, limit: v.limit, offset: v.offset } }).then(r => ({ rows: r.data.assets || [], total: r.data.total || 0 })); } }), [turn]);
  // v19.4: what one import brought (the filter is offered once there is an import)
  const [imports, setImports] = useState([]);
  useEffect(() => { api.get('/assets/imports').then(r => setImports(r.data.imports || [])).catch(() => {}); }, [turn]);
  const filters = useMemo(() => [
    { id: 'type', label: 'Type', options: types.map(t => ({ value: String(t.id), label: t.name })) },
    { id: 'statut', label: 'Statut', options: STATUS_OPTIONS },
    { id: 'organisation', label: 'Organisation', options: [{ value: 'aucune', label: 'Aucune' }, ...orgs.map(o => ({ value: String(o.id), label: o.name }))] },
    { id: 'personne', label: 'Propriétaire', options: [{ value: 'aucun', label: 'Personne' }] },
    { id: 'expire', label: 'Échéances', options: [{ value: 'oui', label: 'Expire bientôt (30 jours) ou sièges dépassés' }] },
    { id: 'vu', label: 'Sources', options: [{ value: 'non', label: 'Plus vu depuis 30 jours par les sources' }] },
    ...(imports.length ? [{ id: 'import', label: 'Import', options: imports.map(i => ({ value: String(i.id), label: `${fmtDate(i.at)}${i.fileName ? ` · ${i.fileName}` : ''}` })) }] : []),
  ], [types, orgs, imports]);
  const bulk = action => async (rows, value) => {
    try {
      const { data } = await api.post('/assets/bulk', { ids: rows.map(r => r.id), action, value });
      if (data.done) toast.success(`${data.done} modifié(s)`);
      onChanged();
      if (data.errors.length) toast.error(data.errors.slice(0, 5).map(e => `${e.name} : ${e.error}`).join('\n'), { duration: 8000 });
    } catch (err) { failed(err); }
  };
  const labels = { id: 'labels', label: 'Imprimer les étiquettes', run: async rows => printLabels({ ids: rows.slice(0, 200).map(r => r.id).join(',') }) };
  const actions = canWrite ? [
    { id: 'person', label: 'Remettre à', render: go => <ObjectPicker autoFocus search={searchPeople(false)} label="À qui les remettre" placeholder="Nom ou adresse e-mail" onPick={p => p && go(p.contactId)} />, run: bulk('person') },
    { id: 'return', label: 'Rendre', run: bulk('return') },
    { id: 'repair', label: 'Mettre en réparation', render: go => <BulkRepair go={go} />, run: bulk('repair') }, // v19.4
    { id: 'status', label: 'Changer le statut', options: STATUS_OPTIONS, run: bulk('status') },
    { id: 'location', label: 'Changer le lieu', render: go => <PlaceBox go={go} />, run: bulk('location') },
    ...(orgs.length ? [{ id: 'organization', label: 'Changer l\'organisation', options: orgs.map(o => ({ value: String(o.id), label: o.name })), run: bulk('organization') }] : []),
    { id: 'warranty', label: 'Changer la garantie', render: go => <BulkDate go={go} />, run: bulk('warranty') },
    { id: 'retire', label: 'Sortir du parc', render: go => <BulkRetire go={go} />, run: bulk('retire') },
    labels,
  ] : [labels];
  return (
    <DataList id="assets" label="Parc" columns={COLUMNS} filters={filters} actions={actions} remote={remote} href={a => `/parc/${a.id}`} defaultSort="name:asc" searchLabel="Nom, n° de série, lieu, personne…"
      tools={v => v.total > 0 && <button type="button" title={v.total > 200 ? 'Les 200 premiers éléments de la liste' : undefined} onClick={() => { const [sort, dir] = v.sort.split(':'); printLabels({ ...query(v), sort, dir }); }} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-3 hover:text-ink-1"><QrCode size={12} aria-hidden="true" />Étiquettes</button>}
      empty="Aucun élément." />
  );
}

export default function Assets() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(null);
  const [types, setTypes] = useState(null);
  const [orgs, setOrgs] = useState([]);
  const [adding, setAdding] = useState(false);
  const [turn, setTurn] = useState(0);
  const can = p => user?.role === 'fondateur' || !!user?.permissions?.includes(p);
  const loadTypes = () => api.get('/assets/types').then(r => setTypes(r.data.types || [])).catch(() => setTypes([]));
  const [todo, setTodo] = useState(null); // v19.4: what waits for someone
  const loadTodo = () => api.get('/assets/attention').then(r => setTodo(Array.isArray(r.data?.groups) ? r.data : { groups: [], total: 0, aside: 0 })).catch(() => setTodo({ groups: [], total: 0, aside: 0 }));
  const empty = !!types && types.every(t => !t.count);
  const again = () => { setTurn(n => n + 1); loadTypes(); };
  const view0 = params.get('vue') || '';
  useEffect(() => { if (enabled && !id) loadTodo(); }, [enabled, id, view0, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api.get('/assets/settings').then(r => { setEnabled(r.data.enabled); if (r.data.enabled) loadTypes(); }).catch(() => setEnabled(false));
    api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);
  // v23.4: the contracts have their own page; the address kept from before leads there, with its filter
  if (!id && view0 === 'licences' && params.get('quoi') === 'contrats') {
    const vue = { active: '', upcoming: 'a-venir', ended: 'termines' }[params.get('etat')] ?? 'tous', q = params.get('q');
    return <Navigate to={`/contrats?${new URLSearchParams({ ...(vue && { vue }), ...(q && { q }) })}`} replace />;
  }
  if (enabled === null || (enabled && !types)) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!enabled) return (
    <div className="p-6 space-y-3 max-w-2xl">
      <h1 className="text-xl font-bold text-ink-1">Parc</h1>
      <p className="text-sm text-ink-3">Le parc recense les éléments de l'espace — ordinateurs, serveurs, logiciels, licences, services — avec leurs champs, leur propriétaire, leur lieu et leurs relations, et les relie aux tickets, problèmes et changements. Coupé tant que l'espace ne l'active pas.</p>
      {user?.role === 'fondateur' ? <button type="button" onClick={() => api.put('/assets/settings', { enabled: true }).then(() => { setEnabled(true); loadTypes(); }).catch(failed)} className={PRIMARY}>Activer le parc</button>
        : <p className="text-xs text-ink-3">Un fondateur peut l'activer.</p>}
    </div>
  );
  if (id) return <AssetRecord key={id} id={id} types={types} orgs={orgs} can={can} onChanged={again} />;
  const views = [['', 'Éléments'], ['a-traiter', 'À traiter', todo?.total], ['prets', 'Prêts'], ['licences', 'Licences et contrats'], ['consommables', 'Consommables'], ...(can('manage_settings') ? [['sources', 'Sources'], ['types', 'Types']] : []), ['csv', 'Importer, exporter']];
  const view = views.some(([v]) => v === params.get('vue')) ? params.get('vue') : '';
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-ink-1">Parc</h1>
        {can('reply_ticket') && types.length > 0 && !empty && !view && !adding && <button type="button" onClick={() => setAdding(true)} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvel élément</button>}
      </div>
      <nav aria-label="Vues du parc" className="flex flex-wrap gap-1 border-b border-overlay/8">
        {views.map(([v, l, n]) => <Link key={v} to={v ? `/parc?vue=${v}` : '/parc'} aria-current={v === view ? 'page' : undefined} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${v === view ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}><span>{l}</span>{n > 0 && <>{' '}<span className="ml-0.5 text-[11px] text-ink-3 tabular-nums">{n}</span></>}</Link>)}
      </nav>
      {!view && adding && <NewAsset types={types} orgs={orgs} onCreated={d => { setAdding(false); again(); navigate(`/parc/${d.id}`); }} onCancel={() => setAdding(false)} />}
      {!view && !adding && <AttentionStrip data={todo} />}
      {!view && !adding && empty && <Start types={types} onTypes={setTypes} canTypes={can('manage_settings')} canWrite={can('reply_ticket')} onNew={() => setAdding(true)} />}
      {!view && !empty && <Elements types={types} orgs={orgs} can={can} turn={turn} onChanged={loadTodo} />}
      {view === 'a-traiter' && <div className="max-w-5xl"><Attention data={todo} reload={loadTodo} canWrite={can('reply_ticket')} /></div>}
      {view === 'prets' && <div className="max-w-3xl"><LoansOverview refresh={turn} /></div>}
      {view === 'consommables' && <div className="max-w-3xl"><Consumables canWrite={can('reply_ticket')} first={Number(params.get('ouvrir')) || null} /></div>}
      {view === 'sources' && <div className="max-w-3xl"><AssetSources types={types} onChanged={again} /></div>}
      {view === 'types' && <div className={`${CARD} max-w-3xl`}><TypesEditor types={types} onChange={setTypes} /></div>}
      {view === 'csv' && <Import types={types} canWrite={can('reply_ticket')} onDone={again} />}
      {view === 'licences' && <Licences />}
    </div>
  );
}
