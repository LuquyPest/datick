import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AtSign, Building2, CircleCheckBig, EyeOff, FileClock, Loader2, Undo2, UserRoundX, Users, UsersRound } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import Folds from '../components/Fold';
import { INPUT } from '../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { fmtDate } from '../utils/format';
import Pair, { WHY } from './clients/Pair';

// Clients → Vue d'ensemble (v20.1, utils/clientCare.js): how many they are, and above all what waits
// for someone, done from here: cards written down twice, organisations nobody looks after, contacts
// of a same company left loose, contracts running out.
const fail = err => toast.error(err.response?.data?.error || 'Erreur');
const ROW = 'flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm';
const LIST = 'divide-y divide-overlay/6';
const NAME = 'font-medium text-ink-1 hover:text-primary-light hover:underline wrap-anywhere';

function Duplicates({ list, canWrite, reload }) {
  const [open, setOpen] = useState(`${list[0]?.a.id}-${list[0]?.b.id}`);
  return (
    <ul className={LIST}>{list.map(p => {
      const key = `${p.a.id}-${p.b.id}`, shown = open === key;
      return (
        <li key={key} className="py-3 space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="flex-1 min-w-48 text-ink-1"><span translate="no">{p.a.name}</span>{p.a.name !== p.b.name && <> · <span translate="no">{p.b.name}</span></>}<span className="block text-xs text-ink-3">{WHY[p.why]}</span></span>
            <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : key)} className={SECONDARY}>{shown ? 'Replier' : 'Comparer'}</button>
          </div>
          {shown && <Pair pair={p} canWrite={canWrite} onDone={reload} />}
        </li>
      );
    })}</ul>
  );
}

function Unmanaged({ list, staff, reload }) {
  const set = (o, id) => api.patch(`/organizations/${o.id}`, { managerId: id }).then(() => { toast.success('Responsable désigné'); return reload(); }).catch(fail);
  return (
    <ul className={LIST}>{list.map(o => (
      <li key={o.id} className={ROW}>
        <span className="flex-1 min-w-48"><Link to={`/organisations/${o.id}`} translate="no" className={NAME}>{o.name}</Link><span className="block text-xs text-ink-3">{o.gone ? 'La personne désignée n\'est plus dans l\'équipe' : `${o.contacts} contact(s), ${o.open} ticket(s) ouvert(s)`}</span></span>
        <select value="" onChange={e => e.target.value && set(o, e.target.value)} aria-label={`Responsable de ${o.name}`} className={`${INPUT} w-52!`}>
          <option value="">Désigner une personne…</option>{staff.map(s => <option key={s.user_id} value={s.user_id} translate="no">{s.username}</option>)}
        </select>
      </li>))}</ul>
  );
}

// People of a same company, without organisation: create it, or give the domain to one that exists
function Domains({ list, orgs, reload }) {
  const [names, setNames] = useState({});
  const [busy, setBusy] = useState(null);
  const guess = d => { const n = d.split('.')[0]; return n.charAt(0).toUpperCase() + n.slice(1); };
  const run = async (d, f, said) => { setBusy(d); try { await f(); toast.success(said); await reload(); } catch (err) { fail(err); } setBusy(null); };
  const create = d => run(d, () => api.post('/organizations', { name: (names[d] ?? guess(d)).trim(), domains: d, parentId: null, portalVisibility: 'none' }), 'Organisation créée, ses contacts l\'ont rejointe');
  const join = (d, id) => { const o = orgs.find(x => String(x.id) === id); return run(d, () => api.patch(`/organizations/${o.id}`, { domains: [...(o.domains || []), d].join(', ') }), 'Domaine ajouté, ses contacts ont rejoint l\'organisation'); };
  return (
    <ul className={LIST}>{list.map(({ domain, contacts, example }) => (
      <li key={domain} className={ROW}>
        <span className="flex-1 min-w-48 text-ink-1"><span translate="no" className="font-medium wrap-anywhere">{`@${domain}`}</span><span className="block text-xs text-ink-3">{`${contacts} contact(s) sans organisation`}{example && <span translate="no">{` · ${example}`}</span>}</span></span>
        <form onSubmit={e => { e.preventDefault(); create(domain); }} className="flex flex-wrap items-center gap-2">
          <input value={names[domain] ?? guess(domain)} onChange={e => setNames(n => ({ ...n, [domain]: e.target.value }))} maxLength={100} aria-label={`Nom de l'organisation pour ${domain}`} className={`${INPUT} w-40!`} />
          <button type="submit" disabled={busy === domain || !(names[domain] ?? guess(domain)).trim()} className={PRIMARY}>Créer l'organisation</button>
          {orgs.length > 0 && <select value="" disabled={busy === domain} onChange={e => e.target.value && join(domain, e.target.value)} aria-label={`Rattacher ${domain} à une organisation existante`} className={`${INPUT} w-44!`}>
            <option value="">Ou la rattacher à…</option>{orgs.map(o => <option key={o.id} value={o.id} translate="no">{o.name}</option>)}
          </select>}
        </form>
      </li>))}</ul>
  );
}

const Rows = ({ list, tab, line, label, to = o => `/organisations/${o.organizationId || o.id}?onglet=${tab}` }) => (
  <ul className={LIST}>{list.map(o => (
    <li key={o.id} className={ROW}>
      <span className="flex-1 min-w-48"><Link to={`/organisations/${o.organizationId || o.id}`} translate="no" className={NAME}>{o.organization || o.name}</Link><span className="block text-xs text-ink-3">{line(o)}</span></span>
      <Link to={to(o)} className={SECONDARY}>{label}</Link>
    </li>))}</ul>
);

export default function Clients() {
  const { user } = useAuth();
  const can = p => user?.role === 'fondateur' || !!user?.permissions?.includes(p);
  const canWrite = can('reply_ticket'), canManage = can('manage_settings');
  const [d, setD] = useState(null);
  const [staff, setStaff] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const load = useCallback(() => {
    if (canManage) api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    return api.get('/clients').then(r => setD(r.data?.figures ? r.data : false)).catch(() => setD(false));
  }, [canManage]);
  useEffect(() => { load(); if (canManage) api.get('/tickets/staff').then(r => setStaff(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, [load, canManage]);
  if (d === null) return <div className="p-6"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (d === false) return <p role="alert" className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const f = d.figures, o = d.organizations;
  const back = p => api.put('/clients/apart', { a: p.a.id, b: p.b.id, apart: false }).then(() => { toast.success('Fiches remises dans la liste'); return load(); }).catch(fail);
  const subjects = [
    { id: 'doubles', title: 'Contacts en double', icon: UsersRound, summary: 'Deux fiches semblent être la même personne.', list: d.duplicates, content: <Duplicates key={d.duplicates.map(p => `${p.a.id}-${p.b.id}`).join()} list={d.duplicates} canWrite={canWrite} reload={load} /> },
    ...(o ? [
      { id: 'responsable', title: 'Organisations sans responsable', icon: UserRoundX, summary: 'Personne dans l\'équipe ne les suit.', list: o.unmanaged, content: <Unmanaged list={o.unmanaged} staff={staff} reload={load} /> },
      { id: 'contrats', title: 'Contrats à renouveler ou presque épuisés', icon: FileClock, summary: 'Selon les alertes réglées sur chaque contrat.', list: o.contracts, content: <Rows list={o.contracts} to={c => `/contrats/${c.id}`} label="Voir le contrat" line={c => <><span translate="no">{c.name}</span>{c.percent != null && <span>{` · ${c.percent} % utilisés`}</span>}{c.days != null && <> · <span>{c.days < 0 ? 'terminé' : `se termine dans ${c.days} jour(s)`}</span></>}</>} /> },
      { id: 'domaines', title: 'Contacts d\'une même société, sans organisation', icon: AtSign, summary: 'Leur adresse e-mail a le même domaine.', list: o.domains, content: <Domains list={o.domains} orgs={orgs} reload={load} /> },
      { id: 'lecteurs', title: 'Organisations dont personne ne voit les tickets', icon: EyeOff, summary: 'L\'espace client les réserve à ses responsables, et aucun n\'est désigné.', list: o.unread, content: <Rows list={o.unread} tab="contacts" label="Désigner une personne" line={x => `${x.contacts} contact(s)`} /> },
      { id: 'vides', title: 'Organisations vides', icon: Building2, summary: 'Ni contact ni domaine d\'adresse : rien ne les rejoindra tout seul.', list: o.empty, content: <Rows list={o.empty} tab="contacts" label="Ajouter un contact" line={x => `${x.open} ticket(s) ouvert(s)`} /> },
    ] : []),
  ].filter(s => s.list.length).map(s => ({ ...s, count: s.list.length }));
  const figures = [['Contacts', f.contacts, '/profils'], ['Sans organisation', f.loose, '/profils?organisation=aucune'], ['Organisations', f.organizations, '/organisations'], ['Tickets ouverts', f.open, '/tickets']];
  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-6xl">
      <div><h1 className="text-xl font-bold text-ink-1">Clients</h1><p className="text-sm text-ink-3">Tes contacts et leurs organisations, et ce qui attend quelqu'un.</p></div>
      <ul className="grid grid-cols-2 lg:grid-cols-4 gap-3">{figures.map(([label, n, to]) => (
        <li key={label}><Link to={to} className="block h-full rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3 hover:border-primary/40"><span className="block text-2xl font-bold text-ink-1 tabular-nums">{n}</span><span className="block text-xs text-ink-3">{label}</span></Link></li>))}</ul>
      <section aria-labelledby="clients-regarder" className="space-y-2">
        <h2 id="clients-regarder" className="text-sm font-semibold text-ink-1">À regarder</h2>
        {!subjects.length ? <p className="flex items-center gap-2 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-6 text-sm text-ink-2"><CircleCheckBig size={17} className="text-emerald-400" aria-hidden="true" />Rien n'attend : pas de doublon, chaque organisation est suivie.</p>
          : <Folds items={subjects} first={subjects[0].id} heading="h3" />}
      </section>
      {d.apart.length > 0 && <Folds heading="h2" items={[{ id: 'apart', icon: Users, title: 'Fiches gardées séparées', summary: `${d.apart.length} paire(s) : le même nom ou la même adresse, mais deux personnes.`, content: (
        <ul className={LIST}>{d.apart.map(p => (
          <li key={`${p.a.id}-${p.b.id}`} className={ROW}>
            <span className="flex-1 min-w-48 text-ink-1">{[p.a, p.b].map((c, i) => <React.Fragment key={c.id}>{i > 0 && ' · '}<Link to={`/profils/${encodeURIComponent(c.memberId)}`} translate="no" className={NAME}>{c.name}</Link></React.Fragment>)}<span className="block text-xs text-ink-3">{p.by && <span translate="no">{p.by}</span>}{p.by && ' · '}{fmtDate(p.at)}</span></span>
            {canWrite && <button type="button" onClick={() => back(p)} className={SECONDARY}><Undo2 size={13} aria-hidden="true" />Remettre dans les doublons</button>}
          </li>))}</ul>) }]} />}
      {d.recent.length > 0 && (
        <section aria-labelledby="clients-recent" className="space-y-2">
          <h2 id="clients-recent" className="text-sm font-semibold text-ink-1">Fait récemment</h2>
          <ul className={`${LIST} rounded-2xl border border-overlay/6 bg-surface-card px-4`}>{d.recent.map(r => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-xs">
              <span className="text-ink-1 font-medium">{r.label}</span>{r.name && (r.href ? <Link to={r.href} translate="no" className="text-primary-light hover:underline">{r.name}</Link> : <span translate="no" className="text-ink-2">{r.name}</span>)}
              <span className="ml-auto text-ink-3"><span translate="no">{r.actor}</span> · <time>{fmtDate(r.at)}</time></span>
            </li>))}</ul>
        </section>
      )}
    </div>
  );
}
