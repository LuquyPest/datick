import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, FilePen, Inbox, Loader2, Plus, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DataList, { eachRow } from '../../components/DataList';
import SortableList, { moved } from '../../components/SortableList';
import { ServiceGroups } from '../../components/PortalHome';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { PROBLEMS, STATES, stateOf } from '../../components/catalog/service';
import { Pill } from '../ServicePage';
import { uiLocale } from '../../i18n';
import { MEMBER_LANG } from '../../i18n/member';
import { SILENT } from '../../utils/serviceForm';
import { fmtDate, fmtSpan } from '../../utils/format';

// Réglages → Catalogue et formulaires → Catalogue de services (v19.2, utils/catalogAdmin.js): what is
// offered, what each service receives, what waits for someone; and the same seen by a requester
const REQUESTS = '/reglages/catalogue-demandes', NONE = <span className="text-ink-3">—</span>;
const spent = h => fmtSpan(h * 3600000);
const Count = ({ n, to, warn }) => (n ? <Link to={to} className={`tabular-nums hover:underline ${warn ? 'text-amber-400 font-semibold' : 'text-primary-light'}`}>{n}</Link> : <span className="text-ink-3 tabular-nums">0</span>);
const count = s => s.fields.filter(f => !SILENT.includes(f.type)).length;
const COLUMNS = [
  { id: 'name', label: 'Service', text: s => s.name, render: s => <span translate="no">{s.icon && <span aria-hidden="true">{`${s.icon} `}</span>}{s.name}</span> },
  { id: 'category', label: 'Catégorie', text: s => s.category || '', render: s => (s.category ? <span translate="no">{s.category}</span> : NONE) },
  { id: 'month', label: '30 jours', text: s => String(s.month), sort: s => s.month, render: s => (
    <span className="inline-flex items-center gap-1.5"><Count n={s.month} to={`${REQUESTS}?service=${s.id}&days=30`} />
      {s.month !== s.before && <span className="inline-flex items-center gap-0.5 text-[11px] text-ink-3" title={`${s.before} les 30 jours d'avant`}>{s.month > s.before ? <TrendingUp size={12} aria-hidden="true" /> : <TrendingDown size={12} aria-hidden="true" />}<span className="sr-only">{`${s.before} les 30 jours d'avant`}</span></span>}</span>) },
  { id: 'open', label: 'En cours', text: s => String(s.open), sort: s => s.open, render: s => <Count n={s.open} to={`${REQUESTS}?service=${s.id}&state=open`} /> },
  { id: 'untaken', label: 'À prendre', text: s => String(s.untaken), sort: s => s.untaken, render: s => <Count n={s.untaken} warn to={`${REQUESTS}?service=${s.id}&state=untaken`} /> },
  { id: 'hours', label: 'Durée moyenne', text: s => (s.hours === null ? '' : spent(s.hours)), sort: s => s.hours, render: s => (s.hours === null ? NONE : <span className="tabular-nums">{spent(s.hours)}</span>) },
  { id: 'rating', label: 'Note', off: true, text: s => (s.rating === null ? '' : `${Number(s.rating).toLocaleString(uiLocale())}/5`), sort: s => s.rating, render: s => (s.rating === null ? NONE : <span className="tabular-nums">{`${Number(s.rating).toLocaleString(uiLocale())}/5`}</span>) },
  { id: 'last', label: 'Dernière demande', off: true, text: s => (s.lastAt ? fmtDate(s.lastAt) : ''), sort: s => (s.lastAt ? new Date(s.lastAt).getTime() : null), render: s => (s.lastAt ? <time>{fmtDate(s.lastAt)}</time> : NONE) },
  { id: 'delay', label: 'Délai annoncé', off: true, text: s => (s.delayDays ? `${s.delayDays} jour(s)` : ''), sort: s => s.delayDays, render: s => (s.delayDays ? `${s.delayDays} jour(s)` : NONE) },
  { id: 'fields', label: 'Champs', off: true, text: s => String(count(s)), sort: count },
  { id: 'address', label: 'Adresse', off: true, text: s => s.address || '', render: s => (s.address ? <span translate="no">{s.address}</span> : NONE) },
  { id: 'state', label: 'État', text: s => STATES[stateOf(s)][0], render: s => <Pill state={stateOf(s)} /> },
];

// What waits for someone, the most pressing first
function Attention({ rows }) {
  const cards = [
    ...rows.filter(s => s.active && s.problems.length).map(s => [`p${s.id}`, AlertTriangle, 'text-red-400', s.name, PROBLEMS[s.problems[0]]?.[0], `/reglages/catalogue/${s.id}?etape=${PROBLEMS[s.problems[0]]?.[1] || ''}`, 'Corriger']),
    ...rows.filter(s => s.untaken > 0).map(s => [`u${s.id}`, Inbox, 'text-amber-400', s.name, `${s.untaken} demande(s) que personne n'a prise(s) en charge`, `${REQUESTS}?service=${s.id}&state=untaken`, 'Voir les demandes']),
    ...rows.filter(s => s.asked > 0).map(s => [`a${s.id}`, ShieldCheck, 'text-sky-400', s.name, `${s.asked} demande(s) en attente d'un accord`, `${REQUESTS}?service=${s.id}&state=asked`, 'Voir les demandes']),
    ...rows.filter(s => s.draft).map(s => [`d${s.id}`, FilePen, 'text-amber-400', s.name, 'Un brouillon attend à côté de la version publiée.', `/reglages/catalogue/${s.id}`, 'Relire et publier']),
  ];
  const [all, setAll] = useState(false);
  if (!cards.length) return null;
  return (
    <section aria-label="À regarder" className="space-y-2">
      <ul className="grid gap-3 lg:grid-cols-2">
        {(all ? cards : cards.slice(0, 4)).map(([key, Icon, tone, name, text, href, label]) => (
          <li key={key} className="flex flex-wrap items-center gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3">
            <Icon size={18} className={`shrink-0 ${tone}`} aria-hidden="true" />
            <div className="flex-1 min-w-48 text-xs text-ink-3"><p className="text-sm font-semibold text-ink-1" translate="no">{name}</p><p>{text}</p></div>
            <Link to={href} className={SECONDARY}>{label}</Link>
          </li>
        ))}
      </ul>
      {cards.length > 4 && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="tap text-xs text-primary-light underline">{all ? 'En voir moins' : `Voir les ${cards.length} points`}</button>}
    </section>
  );
}

// The catalogue as a requester opens it, and the order of the services inside each category
function Seen({ rows, orgs, reload }) {
  const [who, setWho] = useState(''), [sorting, setSorting] = useState(false), [order, setOrder] = useState(null), [busy, setBusy] = useState(false);
  const list = order || rows, shown = list.filter(s => s.active && (!s.organizationIds.length || s.organizationIds.includes(Number(who))));
  const categories = [...new Set(list.map(s => s.category || ''))];
  const move = (category, from, to) => { const own = moved(list.filter(s => (s.category || '') === category), from, to); setOrder(list.map(s => ((s.category || '') === category ? own.shift() : s))); };
  const save = async () => {
    setBusy(true);
    try { await api.put('/catalog/order', { ids: list.map(s => s.id) }); toast.success('Ordre enregistré'); await reload(); setOrder(null); setSorting(false); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {!sorting && <label className="inline-flex items-center gap-2 text-xs text-ink-3"><span>Vu par</span><select value={who} onChange={e => setWho(e.target.value)} className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs"><option value="">Un client sans organisation</option>{orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
        <span className="ml-auto flex flex-wrap gap-2">{sorting ? <>
          <button type="button" onClick={() => { setOrder(null); setSorting(false); }} disabled={busy} className={SECONDARY}>Annuler</button>
          <button type="button" onClick={save} disabled={busy || !order} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer l'ordre</button>
        </> : <button type="button" onClick={() => setSorting(true)} className={SECONDARY}>Changer l'ordre</button>}</span>
      </div>
      {sorting ? categories.map(c => (
        <section key={c} aria-label={c || 'Sans catégorie'} className="space-y-2">
          <h2 className="text-xs font-semibold text-ink-3" translate={c ? 'no' : undefined}>{c || 'Sans catégorie'}</h2>
          <SortableList items={list.filter(s => (s.category || '') === c)} keyOf={s => s.id} nameOf={s => s.name} onMove={(a, b) => move(c, a, b)} label={c || 'Sans catégorie'}>
            {s => <span className="flex flex-wrap items-center gap-2 py-1.5 text-sm text-ink-1"><span translate="no" className="wrap-anywhere">{`${s.icon ? `${s.icon} ` : ''}${s.name}`}</span>{!s.active && <Pill state={stateOf(s)} />}</span>}
          </SortableList>
        </section>
      )) : shown.length ? (
        // A picture of the page: the tiles open the service here, not a request
        <div data-no-translate lang={MEMBER_LANG} className="@container rounded-2xl border border-overlay/8 bg-base p-4 sm:p-6 space-y-5"><ServiceGroups services={shown} columns={3} linkTo={s => `/reglages/catalogue/${s.id}`} /></div>
      ) : <p className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-10 text-center text-sm text-ink-3">Aucun service publié pour ce client : il ouvre un ticket sans formulaire.</p>}
    </div>
  );
}

const MOVED = { recurrents: 'recurrents', taches: 'modeles-taches' }; // the views of before v19.2
export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState(null), [portal, setPortal] = useState(true), [orgs, setOrgs] = useState([]);
  const load = useCallback(() => Promise.all([api.get('/catalog'), api.get('/catalog/overview')]).then(([c, o]) => {
    const use = new Map((o.data.services || []).map(x => [x.id, x]));
    setPortal(o.data.portal !== false); setRows((c.data.services || []).map(s => ({ month: 0, before: 0, open: 0, untaken: 0, asked: 0, lastAt: null, hours: null, rating: null, problems: [], ...use.get(s.id), ...s })));
  }).catch(() => setRows(false)), []);
  useEffect(() => { load(); api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : r.data?.organizations || [])).catch(() => {}); }, [load]);
  const view = params.get('vue');
  if (Object.hasOwn(MOVED, view || '')) return <Navigate to={`/reglages/${MOVED[view]}`} replace />;
  if (rows === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  if (rows === null) return <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  const client = view === 'demandeur', categories = [...new Set(rows.map(s => s.category).filter(Boolean))].sort();
  const turn = active => async list => { await eachRow(list.filter(s => s.active !== active), s => api.patch(`/catalog/${s.id}`, { active })); await load(); };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Vue" className="flex flex-wrap gap-1.5">
          {[['', 'Services'], ['demandeur', 'Vu par le demandeur']].map(([id, label]) => <button key={id} type="button" aria-pressed={client === !!id} onClick={() => setParams(id ? { vue: id } : {}, { replace: true })} className={`px-3 py-2 rounded-lg text-xs border ${client === !!id ? 'border-primary/50 bg-primary/10 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>)}
        </div>
        <Link to={rows.length ? '/reglages/catalogue-modeles' : '/reglages/catalogue/nouveau'} className={`${PRIMARY} ml-auto`}><Plus size={13} aria-hidden="true" />Nouveau service</Link>
      </div>
      {!portal && <p className="rounded-2xl border border-amber-500/25 bg-amber-500/6 px-4 py-3 text-xs text-ink-2"><span>L'espace membre est désactivé : seuls les formulaires ouverts à tous par leur adresse reçoivent des demandes.</span>{' '}<Link to="/reglages/fonctions" className="text-primary-light underline">Voir les fonctions</Link></p>}
      {client ? <Seen rows={rows} orgs={orgs} reload={load} /> : <>
        <Attention rows={rows} />
        <DataList id="services" label="Services" rows={rows} columns={COLUMNS} href={s => `/reglages/catalogue/${s.id}`} searchLabel="Chercher un service"
          empty={<><p>Aucun service pour l'instant. Pars d'un modèle : le formulaire est déjà écrit.</p><Link to="/reglages/catalogue-modeles" className={`${SECONDARY} mt-3`}>Voir les modèles</Link></>}
          filters={[{ id: 'etat', label: 'État', options: Object.entries(STATES).map(([value, [label]]) => ({ value, label })), match: (s, v) => stateOf(s) === v }, ...(categories.length ? [{ id: 'categorie', label: 'Catégorie', options: categories.map(x => ({ value: x, label: x })), match: (s, v) => s.category === v }] : [])]}
          actions={[{ id: 'on', label: 'Publier', run: turn(true) }, { id: 'off', label: 'Retirer du catalogue', run: turn(false) }]} />
      </>}
    </div>
  );
}
