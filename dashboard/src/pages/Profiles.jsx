import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Ban, FileCheck2, Loader2, MessageCircle, ShieldCheck, Tag, Unlink } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import DataList, { eachRow } from '../components/DataList';
import BlockForm from '../components/BlockForm';
import KindIcon, { KIND } from '../components/KindIcon';
import LabelChips from '../components/LabelChips';
import ObjectPicker, { INPUT } from '../components/ObjectPicker';
import { TextProperty } from '../components/PropertyFields';
import RecordPage, { ActivityTab, Property, SECONDARY, TextBlock } from '../components/RecordPage';
import { ASSET_STATUS, withIcon } from '../utils/assets';
import { confirmToast } from '../utils/confirmToast';
import { fmtSeconds } from '../utils/duration';
import { fmtDate } from '../utils/format';
import { Post, PostForm } from './contacts/Discussion';
import PortalTab from './contacts/PortalTab';
import Pair, { WHY } from './clients/Pair';

// Contacts (utils/contacts.js): one card per person, whatever they write from. v15.3: a list and a
// page, like the tickets (components/DataList.jsx, components/RecordPage.jsx)
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const TITLE = 'text-sm font-semibold text-ink-1';
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };
const urlOf = memberId => `/profiles/${encodeURIComponent(memberId)}`;
const useOrgs = on => {
  const [orgs, setOrgs] = useState([]);
  useEffect(() => { if (on) api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, [on]);
  return orgs;
};

const Kinds = ({ kinds }) => <span className="inline-flex items-center gap-1.5">{(kinds?.length ? kinds : ['discord']).map(k => <KindIcon key={k} kind={k} size={13} />)}</span>;

const COLUMNS = [
  { id: 'name', label: 'Contact', text: m => m.tag || m.member_id, render: m => <><span translate="no">{m.tag || m.member_id}</span> {m.labels?.length > 0 && <span translate="no"><LabelChips labels={m.labels} /></span>}</> },
  { id: 'email', label: 'E-mail', text: m => m.email || '', render: m => m.email && <span translate="no">{m.email}</span> },
  { id: 'organization', label: 'Organisation', text: m => m.org_name || '', render: m => m.org_name && <Link to={`/organisations/${m.org_id}`} translate="no" className="hover:text-primary-light">{m.org_name}</Link> },
  { id: 'open', label: 'Tickets ouverts', text: m => String(m.open), render: m => <span className={`tabular-nums ${m.open ? 'font-semibold text-ink-1' : 'text-ink-3'}`}>{m.open}</span> },
  { id: 'tickets', label: 'Tickets en tout', text: m => String(m.tickets), render: m => <span className="tabular-nums">{m.tickets}</span> },
  { id: 'last', label: 'Dernière activité', text: m => (m.last_at ? fmtDate(m.last_at) : '') },
  { id: 'kinds', label: 'Écrit par', text: m => (m.kinds || []).map(k => KIND[k]?.label || k).join(', '), render: m => <Kinds kinds={m.kinds} />, sort: false },
  { id: 'notes', label: 'Notes de l\'équipe', text: m => (m.notes ? String(m.notes) : ''), sort: false, off: true },
];
const load = v => {
  const [sort, dir] = v.sort.split(':');
  return api.get('/profiles', { params: { q: v.q || undefined, organization: v.filters.organisation, kind: v.filters.canal, open: v.filters.ouverts, sort, dir, limit: v.limit, offset: v.offset } })
    .then(r => ({ rows: (r.data.members || []).map(m => ({ ...m, id: m.contact_id || m.member_id })), total: r.data.total || 0 }));
};
const REMOTE = { load };

// csv: taking the whole address book away is for those who manage the space
function Directory({ canWrite, canManage }) {
  const orgs = useOrgs(true);
  const filters = useMemo(() => [
    { id: 'ouverts', label: 'Tickets', options: [{ value: 'oui', label: 'Avec des tickets ouverts' }, { value: 'non', label: 'Sans ticket ouvert' }] },
    { id: 'organisation', label: 'Organisation', options: [{ value: 'aucune', label: 'Aucune' }, ...orgs.map(o => ({ value: String(o.id), label: o.name }))] },
    { id: 'canal', label: 'Écrit par', options: Object.entries(KIND).map(([value, k]) => ({ value, label: k.label })) },
  ], [orgs]);
  const actions = canWrite ? [
    { id: 'organization', label: 'Changer l\'organisation', options: [{ value: 'auto', label: 'Selon le domaine de l\'adresse' }, ...filters[1].options],
      run: (rows, v) => eachRow(rows, m => api.put(`${urlOf(m.member_id)}/organization`, v === 'auto' ? { auto: true } : { organizationId: v === 'aucune' ? null : Number(v) })) },
  ] : [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div><h1 className="text-xl font-bold text-ink-1">Contacts</h1><p className="text-xs text-ink-3">Une fiche par personne, quel que soit le canal : Discord, e-mail, web.</p></div>
      <DataList id="contacts" label="Contacts" columns={COLUMNS} filters={filters} actions={actions} remote={REMOTE} csv={canManage} href={m => `/profils/${encodeURIComponent(m.member_id)}`} defaultSort="last:desc" searchLabel="Nom, adresse e-mail, pseudo ou ID"
        empty="Aucun contact. Une fiche se crée toute seule au premier ticket d'une personne." />
    </div>
  );
}

// Organisation of the contact (v5.3): by its e-mail domain, or placed by hand
function OrgProperties({ memberId, org, orgs, canWrite, canManage, onChanged }) {
  const put = body => api.put(`${urlOf(memberId)}/organization`, body).then(() => { toast.success('Organisation mise à jour'); onChanged(); }).catch(failed);
  const options = [{ value: 'auto', label: !org.manual && org.name ? `${org.name} (selon le domaine)` : 'Selon le domaine' }, { value: '', label: 'Aucune' }, ...orgs.map(o => ({ value: String(o.id), label: `${o.parentId ? '— ' : ''}${o.name}` }))];
  return (
    <>
      {canWrite ? <Property label="Organisation" value={org.manual ? String(org.id || '') : 'auto'} options={options} onChange={v => put(v === 'auto' ? { auto: true } : { organizationId: v ? Number(v) : null })} />
        : <Property label="Organisation">{org.name ? <span translate="no">{org.name}</span> : '—'}</Property>}
      {org.id && <Link to={`/organisations/${org.id}`} className="tap inline-block text-xs text-primary-light hover:underline">Ouvrir l'organisation</Link>}
      {canManage && org.id && org.portalVisibility === 'manager' && (
        <label className="flex items-start gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={org.portalManager} onChange={e => put({ portalManager: e.target.checked })} className="accent-primary mt-0.5 shrink-0" />
          Responsable côté client : voit les tickets de l'organisation dans l'espace client
        </label>
      )}
      {/* v12 (ROADMAP 3.5): manages the organisation's contacts from the member space */}
      {canManage && org.id && (
        <label className="flex items-start gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={!!org.orgAdmin} onChange={e => put({ orgAdmin: e.target.checked })} className="accent-primary mt-0.5 shrink-0" />
          Administrateur délégué : gère les contacts de l'organisation depuis l'espace client
        </label>
      )}
    </>
  );
}

function Labels({ labels, onSave }) {
  const [text, setText] = useState('');
  const add = e => { e.preventDefault(); if (text.trim()) { onSave([...labels, text.trim()]); setText(''); } };
  return (
    <div className="pt-3 border-t border-overlay/6 space-y-2">
      <p className="text-xs text-ink-3">Étiquettes</p>
      {labels.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {labels.map(l => (
            <li key={l} className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/25"><span translate="no">{l}</span>
              {onSave && <button type="button" onClick={() => onSave(labels.filter(x => x !== l))} aria-label={`Retirer l'étiquette ${l}`} className="tap hover:text-red-400">×</button>}</li>
          ))}
        </ul>
      )}
      {!onSave && !labels.length && <p className="text-xs text-ink-4">—</p>}
      {onSave && labels.length < 10 && (
        <form onSubmit={add} className="flex items-center gap-1.5"><Tag size={12} className="text-ink-4 shrink-0" aria-hidden="true" />
          <input value={text} onChange={e => setText(e.target.value)} maxLength={30} placeholder="Ajouter une étiquette" aria-label="Nouvelle étiquette" className={INPUT} /></form>
      )}
    </div>
  );
}

// The ways this person writes; another card is merged into this one, an identity taken out of it
function Identities({ p, memberId, canWrite, onChanged }) {
  const navigate = useNavigate();
  const search = q => api.get('/profiles', { params: { q } }).then(r => (r.data?.members || []).filter(m => m.contact_id && m.contact_id !== p.contact?.id).slice(0, 8)
    .map(m => ({ id: m.contact_id, member: m.member_id, name: m.tag, detail: m.email || m.member_id })));
  const merge = async m => {
    if (!await confirmToast(`Fusionner ${m.name} dans cette fiche ? Ses identités, sa discussion et ses étiquettes rejoignent celle-ci ; les tickets ne bougent pas.`)) return;
    try { await api.post(`${urlOf(memberId)}/merge`, { other: m.member }); toast.success('Contacts fusionnés'); onChanged(); } catch (err) { failed(err); }
  };
  const detach = async i => {
    if (!await confirmToast(`Détacher ${i.label || i.value} ? Cette identité retrouve une fiche à elle.`)) return;
    try { await api.delete(`${urlOf(memberId)}/identities/${encodeURIComponent(i.value)}`); toast.success('Identité détachée'); navigate(`/profils/${encodeURIComponent(p.member_id)}`); onChanged(); } catch (err) { failed(err); }
  };
  return (
    <section className={`${CARD} space-y-3`}>
      <h2 className={TITLE}>Identités</h2>
      <ul className="divide-y divide-overlay/5">
        {p.identities.map(i => (
          <li key={i.value} className="flex items-center gap-2.5 py-2 text-sm">
            <KindIcon kind={i.kind} size={14} />
            <span className="min-w-0 text-ink-1 wrap-anywhere" translate="no">{i.label || i.value}</span>
            {i.primary && p.identities.length > 1 && <span className="text-xs text-ink-3">principale</span>}
            {canWrite && !i.primary && <button type="button" onClick={() => detach(i)} aria-label={`Détacher ${i.label || i.value}`} title="Détacher" className="tap ml-auto text-ink-4 hover:text-red-400"><Unlink size={13} /></button>}
          </li>
        ))}
      </ul>
      {canWrite && p.contact && (
        <div className="max-w-md space-y-1">
          <ObjectPicker search={search} label="Fusionner avec un autre contact" placeholder="Fusionner avec un autre contact : nom ou adresse" onPick={m => m && merge(m)} />
          <p className="text-xs text-ink-3">La même personne a deux fiches ? Celle que tu choisis rejoint celle-ci.</p>
        </div>
      )}
    </section>
  );
}

// v20.1: the cards that look like this one, said on the card itself
function SameAs({ contactId, canWrite, onChanged }) {
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => { api.get(`/clients/duplicates/${contactId}`).then(r => setList(Array.isArray(r.data?.duplicates) ? r.data.duplicates : [])).catch(() => {}); }, [contactId]);
  if (!list.length) return null;
  const pair = list[0], other = pair.a.id === contactId ? pair.b : pair.a;
  const done = () => { setOpen(false); setList([]); onChanged(); }; // an address leads to the card that holds it now
  return (
    <section aria-label="Doublon possible" className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="flex-1 min-w-48 text-ink-1"><span className="font-semibold">Une autre fiche semble être la même personne :</span> <span translate="no">{other.name}</span><span className="block text-xs text-ink-3">{WHY[pair.why]}</span></span>
        <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className={SECONDARY}>{open ? 'Replier' : 'Comparer'}</button>
      </div>
      {open && <Pair pair={pair} canWrite={canWrite} onDone={done} />}
    </section>
  );
}

const Figure = ({ label, children }) => <div className="min-w-0"><dt className="text-xs text-ink-3">{label}</dt><dd className="mt-0.5 text-base font-semibold text-ink-1">{children}</dd></div>;

function ProfileView({ memberId }) {
  const { user } = useAuth();
  const founder = user?.role === 'fondateur';
  const canWrite = founder || !!user?.permissions?.includes('reply_ticket');
  const canManage = founder || !!user?.permissions?.includes('manage_settings');
  const orgs = useOrgs(canWrite);
  const [p, setP] = useState(null);
  const [posts, setPosts] = useState(null);
  const [things, setThings] = useState({ assets: null, objects: null }); // null: not there, or not allowed
  const [blocking, setBlocking] = useState(false);
  const [version, setVersion] = useState(0);
  const again = () => setVersion(v => v + 1);
  useEffect(() => {
    let live = true;
    api.get(urlOf(memberId)).then(r => {
      if (!live) return;
      setP(r.data);
      const cid = r.data.contact?.id;
      if (!cid) return;
      const part = (url, key) => api.get(url, { params: { contact: cid, limit: 100 } }).then(x => { if (live && Array.isArray(x.data?.[key])) setThings(t => ({ ...t, [key]: x.data })); }).catch(() => {});
      api.get('/assets/settings').then(s => { if (s.data?.enabled) part('/assets', 'assets'); }).catch(() => {});
      part('/objects', 'objects');
    }).catch(() => { if (live) setP(false); });
    api.get(`${urlOf(memberId)}/posts`).then(r => { if (live) setPosts(Array.isArray(r.data) ? r.data : []); }).catch(() => { if (live) setPosts([]); });
    return () => { live = false; };
  }, [memberId, version]);
  const avatar = p?.avatar;
  const Avatar = useCallback(props => (avatar ? <img src={avatar} alt="" className="w-11 h-11 rounded-xl" /> : <MessageCircle {...props} />), [avatar]);
  if (p === false) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Profil introuvable.</p><Link to="/profils" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  if (!p) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;

  const c = p.contact, name = p.tag || p.username || 'Contact';
  const editable = canWrite && !!c;
  const set = k => (editable ? async v => { try { await api.patch(`${urlOf(memberId)}/contact`, { [k]: v }); toast.success('Fiche enregistrée'); again(); return true; } catch (err) { return failed(err); } } : undefined);
  const saveLabels = async labels => { try { const r = await api.put(`${urlOf(memberId)}/labels`, { labels }); setP(x => ({ ...x, labels: r.data.labels })); } catch (err) { failed(err); } };
  const unblock = async () => {
    if (!await confirmToast('Débloquer ce contact ?')) return;
    try { for (const id of p.blocked?.length ? p.blocked : [p.blacklist.user_id]) await api.delete(`/blacklist/${encodeURIComponent(id)}`); toast.success('Contact débloqué'); again(); } catch (err) { failed(err); }
  };
  const post = async text => { try { const r = await api.post(`${urlOf(memberId)}/posts`, { content: text }); setPosts(r.data.posts); return true; } catch (err) { return failed(err); } };
  const thread = list => list.map(x => <Post key={x.id} post={x} me={user?.id} isFounder={founder} canWrite={canWrite} onChange={setPosts} />);
  const pinned = (posts || []).filter(x => x.pinned);

  const openOnes = p.tickets.filter(t => t.status === 'open').slice(0, 5);
  const overview = (
    <>
      {c && <SameAs key={version} contactId={c.id} canWrite={canWrite} onChanged={again} />}
      {p.blacklist && <p className="flex items-start gap-2 rounded-2xl border border-red-500/25 bg-red-500/5 px-4 py-3 text-sm text-red-400"><Ban size={14} aria-hidden="true" className="mt-0.5 shrink-0" /><span><span>Sur la liste noire</span>{p.blacklist.reason && <span translate="no">{` : ${p.blacklist.reason}`}</span>}{p.blacklist.expires_at && <> · <span>{`jusqu'au ${fmtDate(p.blacklist.expires_at)}`}</span></>}</span></p>}
      <dl className={`${CARD} grid grid-cols-2 sm:grid-cols-4 gap-4`}>
        <Figure label="Tickets ouverts">{`${p.stats.open} sur ${p.stats.tickets}`}</Figure>
        <Figure label="Note moyenne donnée">{p.stats.ratingAvg ?? '—'}{!!p.stats.ratings && <span className="text-xs text-ink-3 font-normal">{` · ${p.stats.ratings} avis`}</span>}</Figure>
        <Figure label="Temps passé">{fmtSeconds(p.stats.timeSeconds)}</Figure>
        <Figure label="Dernier ticket">{fmtDate(p.stats.last, { dateStyle: 'short' })}</Figure>
      </dl>
      {openOnes.length > 0 && (
        <section className={CARD}>
          <div className="flex items-center justify-between gap-2"><h2 className={TITLE}>Tickets ouverts</h2><Link to="?onglet=tickets" className="tap text-xs text-primary-light hover:underline">Tous ses tickets</Link></div>
          <ul className="mt-1 divide-y divide-overlay/5">{openOnes.map(t => <li key={t.id} className="flex items-center gap-3 py-2 text-sm"><Link to={`/tickets/${t.id}`} translate="no" className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>{t.created_at && <time className="text-xs text-ink-3 whitespace-nowrap">{fmtDate(t.created_at, { dateStyle: 'short' })}</time>}</li>)}</ul>
        </section>
      )}
      {pinned.length > 0 && <section className="space-y-2" aria-label="Messages épinglés">{thread(pinned)}</section>}
      {(c || p.identities) && <TextBlock title="Notes" value={c?.notes} onSave={set('notes')} placeholder="Société, téléphone, contexte…" />}
      {p.fields.length > 0 && (
        <section className={CARD}>
          <h2 className={TITLE}>Dernières réponses à tes champs</h2>
          <dl className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2 text-sm" translate="no">{p.fields.map(f => <div key={f.label} className="flex gap-2"><dt className="text-ink-3">{f.label}</dt><dd className="text-ink-1 wrap-anywhere">{f.value}</dd></div>)}</dl>
        </section>
      )}
      {p.identities && <Identities p={p} memberId={memberId} canWrite={canWrite} onChanged={again} />}
    </>
  );
  const tickets = (
    <section className={CARD}>
      {!p.tickets.length && <p className="text-sm text-ink-3">Aucun ticket visible.</p>}
      <ul className="divide-y divide-overlay/5">
        {p.tickets.map(t => (
          <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
            {p.identities?.length > 1 && t.owner_id && <KindIcon kind={p.identities.find(i => i.value === t.owner_id)?.kind} size={13} />}
            <Link to={`/tickets/${t.id}`} translate="no" className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>
            <span className={`text-xs ${t.status === 'open' ? 'text-emerald-300' : 'text-ink-3'}`}>{t.status === 'open' ? 'Ouvert' : 'Fermé'}</span>
            {t.created_at && <time className="hidden sm:inline text-xs text-ink-3 whitespace-nowrap">{fmtDate(t.created_at, { dateStyle: 'short' })}</time>}
          </li>
        ))}
      </ul>
      {p.tickets.length >= 100 && <p className="mt-2 text-xs text-ink-3">Les 100 derniers tickets.</p>}
    </section>
  );
  const discussion = (
    <>
      {canWrite && <div className={CARD}><PostForm placeholder="Message à l'équipe sur ce contact" onSubmit={post} /></div>}
      {!posts ? <Loader2 size={16} className="animate-spin text-ink-4" /> : !posts.length ? <p className="text-sm text-ink-3">Aucun message pour l'instant.</p> : thread(posts)}
    </>
  );
  const rows = (list, to, detail) => <section className={CARD}><ul className="divide-y divide-overlay/5 text-sm">{list.map(x => <li key={x.id} className="flex flex-wrap items-center gap-x-3 py-2"><Link to={`${to}/${x.id}`} translate="no" className="text-ink-1 hover:text-primary-light">{withIcon(x)}</Link>{detail(x)}</li>)}</ul></section>;
  const { assets, objects } = things;
  return (
    <RecordPage list="/profils" listLabel="Contacts" icon={Avatar} title={name} maxTitle={100} onTitle={set('displayName')}
      badge={p.blacklist && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-red-500/25 bg-red-500/8 text-[11px] font-semibold text-red-400"><Ban size={11} aria-hidden="true" />Bloqué</span>}
      subtitle={<span translate="no">{c?.email || p.member_id}</span>}
      actions={founder && <>
        {!p.blacklist && <button type="button" onClick={() => setBlocking(true)} className={`${SECONDARY} hover:text-red-400`}><Ban size={13} aria-hidden="true" />Bloquer</button>}
        {p.blacklist && <button type="button" onClick={unblock} className={SECONDARY}><Ban size={13} aria-hidden="true" />Débloquer</button>}
        <Link to={`/members?id=${encodeURIComponent(p.member_id)}`} className={SECONDARY}><ShieldCheck size={13} aria-hidden="true" />Données RGPD</Link>
        <Link to={`/reglages/donnees-personnelles/demandes/nouvelle?personne=${encodeURIComponent(p.member_id)}`} className={SECONDARY}><FileCheck2 size={13} aria-hidden="true" />Noter une demande</Link>
      </>}
      tabs={[
        { id: 'apercu', label: 'Aperçu', content: overview },
        { id: 'tickets', label: 'Tickets', count: p.stats.tickets, content: tickets },
        { id: 'discussion', label: 'Discussion de l\'équipe', count: posts?.length, content: discussion },
        ...(assets?.assets.length ? [{ id: 'materiel', label: 'Matériel', count: assets.total, content: rows(assets.assets, '/parc', a => <><span className="text-xs text-ink-3" translate="no">{[a.typeName, a.serial].filter(Boolean).join(' · ')}</span><span className="ml-auto text-xs text-ink-3">{ASSET_STATUS[a.status]}</span></>) }] : []),
        ...(objects?.objects.length ? [{ id: 'objets', label: 'Objets', count: objects.total, content: rows(objects.objects, '/objets', o => <span className="text-xs text-ink-3" translate="no">{o.typeName}</span>) }] : []),
        { id: 'espace', label: 'Espace client', content: <PortalTab key={version} memberId={memberId} /> },
        { id: 'activite', label: 'Activité', content: <ActivityTab key={version} url={`${urlOf(memberId)}/activity`} /> },
      ].map(t => (blocking ? { ...t, content: <><BlockForm name={name} identities={p.identities?.length ? p.identities : [{ value: p.member_id, kind: 'discord' }]} onDone={ok => { setBlocking(false); if (ok) again(); }} />{t.content}</> } : t))}
      side={<>
        <TextProperty label="E-mail" type="email" max={254} value={c?.email} onSave={set('email')} />
        {p.organization && <OrgProperties memberId={memberId} org={p.organization} orgs={orgs} canWrite={canWrite} canManage={canManage} onChanged={again} />}
        <Property label="Premier ticket">{fmtDate(p.stats.first, { dateStyle: 'short' })}</Property>
        <Labels labels={p.labels} onSave={canWrite ? saveLabels : undefined} />
      </>} />
  );
}

export default function Profiles() {
  const { memberId } = useParams();
  const { user } = useAuth();
  if (memberId) return <ProfileView key={memberId} memberId={memberId} />;
  const can = p => user?.role === 'fondateur' || !!user?.permissions?.includes(p);
  return <Directory canWrite={can('reply_ticket')} canManage={can('manage_settings')} />;
}
