import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Building2, FileText, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import ContractsPanel from '../components/ContractsPanel';
import DataList, { eachRow } from '../components/DataList';
import { INPUT } from '../components/ObjectPicker';
import PortalBranding, { PLAIN_KEYS, cleanLinks } from '../components/PortalBranding';
import RecordPage, { ActivityTab, EditableText, PRIMARY, Property, SECONDARY, TextBlock } from '../components/RecordPage';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';

// Organisations (v5.3, utils/organizations.js): contacts grouped by e-mail domain or by hand,
// with their own hours, SLA (Paramètres → Horaires → objectifs), team and account manager.
// v15.1: a list and a page, like the tickets (components/DataList.jsx, components/RecordPage.jsx)
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const VISIBILITY = [{ value: 'none', label: 'Chacun ne voit que les siens' }, { value: 'manager', label: 'Ses responsables' }, { value: 'all', label: 'Tous ses membres' }];
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };

// v12 (ROADMAP 2.8): the portal of the organisation's members — loaded when opened, saved on its own
function OrgPortalPanel({ orgId }) {
  const [portal, setPortal] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get(`/organizations/${orgId}/portal`).then(r => (r.data?.portal && typeof r.data.portal === 'object' ? setPortal(r.data.portal) : setFailed(true))).catch(() => setFailed(true));
  }, [orgId]);
  const save = async () => {
    setSaving(true);
    try {
      const body = { ...portal, links: cleanLinks(portal.links) };
      for (const k of ['name', 'welcome', 'termsText', 'termsUrl', 'privacyText', 'privacyUrl']) body[k] = typeof body[k] === 'string' && body[k].trim() ? body[k].trim() : null;
      const r = await api.put(`/organizations/${orgId}/portal`, body);
      setPortal(r.data.portal);
      toast.success('Portail de l\'organisation enregistré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSaving(false); }
  };
  return (
    <section className={CARD}>
      {failed ? <p className="text-xs text-ink-3">Indisponible.</p> : !portal ? <Loader2 size={14} className="animate-spin text-ink-4" /> : (
        <div className="space-y-2">
          <PortalBranding cfg={portal} set={(k, v) => setPortal(p => ({ ...p, [k]: v }))} keys={PLAIN_KEYS} org title="Ce que voient les membres de l'organisation" />
          <button type="button" onClick={save} disabled={saving} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">
            {saving && <Loader2 size={12} className="animate-spin" />}Enregistrer le portail
          </button>
          <Link to={`/reglages/accueil-clients?org=${orgId}`} className="tap ml-3 text-xs text-primary-light underline">Page d'accueil de cette organisation</Link>
        </div>
      )}
    </section>
  );
}


// The free fields of the organisation (contract number, customer code…)
function FieldsBlock({ fields, onSave }) {
  const [rows, setRows] = useState(null);
  const entries = Object.entries(fields || {});
  if (!rows) return (
    <section className={CARD}>
      <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-ink-1">Champs</h2>
        <button type="button" onClick={() => setRows(entries.length ? entries : [['', '']])} className="text-xs text-primary-light hover:underline">Modifier les champs</button></div>
      {entries.length === 0 ? <p className="mt-2 text-sm text-ink-4">Numéro de client, contrat, adresse…</p> : (
        <dl className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2 text-sm">{entries.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="text-ink-3">{k}</dt><dd className="text-ink-1 wrap-anywhere" translate="no">{String(v)}</dd></div>)}</dl>
      )}
    </section>
  );
  const put = (i, k, v) => setRows(l => l.map((r, j) => (j === i ? (k ? [r[0], v] : [v, r[1]]) : r)));
  return (
    <section className={`${CARD} space-y-2`}>
      <h2 className="text-sm font-semibold text-ink-1">Champs</h2>
      {rows.map(([k, v], i) => (
        <div key={i} className="flex gap-2">
          <input value={k} onChange={e => put(i, 0, e.target.value)} placeholder="Contrat" aria-label="Nom du champ" className={`${INPUT} w-40!`} />
          <input value={v} onChange={e => put(i, 1, e.target.value)} placeholder="Support Or, jusqu'au 31/12" aria-label="Valeur du champ" className={INPUT} />
          <button type="button" onClick={() => setRows(l => l.filter((_, j) => j !== i))} aria-label="Retirer le champ" className="tap text-ink-3 hover:text-red-400"><Trash2 size={13} /></button>
        </div>
      ))}
      {rows.length < 20 && <button type="button" onClick={() => setRows(l => [...l, ['', '']])} className="text-xs text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={12} aria-hidden="true" />Ajouter un champ</button>}
      <div className="flex gap-1.5">
        <button type="button" className={PRIMARY} onClick={async () => { if (await onSave(Object.fromEntries(rows.filter(([k, v]) => k.trim() && String(v).trim()))) !== false) setRows(null); }}>Enregistrer</button>
        <button type="button" onClick={() => setRows(null)} className={SECONDARY}>Annuler</button>
      </div>
    </section>
  );
}

function OrgTickets({ id }) {
  const [data, setData] = useState(null);
  useEffect(() => { api.get('/tickets', { params: { organization: id, status: 'open', page: 1 } }).then(r => setData(r.data)).catch(() => setData(false)); }, [id]);
  if (data === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!data) return <p className="text-sm text-ink-3">Indisponible.</p>;
  return (
    <section className={CARD}>
      {data.tickets.length === 0 && <p className="text-sm text-ink-3">Aucun ticket ouvert.</p>}
      <ul className="divide-y divide-overlay/5">
        {data.tickets.map(t => (
          <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
            <Link to={`/tickets/${t.id}`} className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>
            <span className="text-xs text-ink-3 truncate max-w-32" translate="no">{t.owner_tag}</span><time className="text-xs text-ink-3 whitespace-nowrap">{fmtDate(t.created_at)}</time>
          </li>
        ))}
      </ul>
      <Link to={`/tickets?organization=${id}`} className="inline-block mt-3 text-xs text-primary-light hover:underline">Ouvrir dans la liste des tickets</Link>
    </section>
  );
}

function OrgContacts({ id }) {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(`/organizations/${id}/contacts`).then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList(false)); }, [id]);
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!list) return <p className="text-sm text-ink-3">Indisponible.</p>;
  return (
    <section className={CARD}>
      {list.length === 0 && <p className="text-sm text-ink-3">Aucun contact. Un contact rejoint l'organisation par le domaine de son adresse e-mail, ou à la main depuis sa fiche.</p>}
      <ul className="divide-y divide-overlay/5">
        {list.map(c => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-3 py-2 text-sm">
            <Link to={`/profils/${encodeURIComponent(c.identity)}`} className="text-ink-1 hover:text-primary-light" translate="no">{c.display_name}</Link>
            {c.email && <span className="text-xs text-ink-3" translate="no">{c.email}</span>}
            {!!Number(c.org_manual) && <span className="ml-auto text-xs text-ink-3">rattaché à la main</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Detail({ id, orgs, ctx, setOrgs, canManage }) {
  const navigate = useNavigate();
  const o = orgs.find(x => String(x.id) === id);
  if (!o) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Organisation introuvable.</p><Link to="/organisations" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  // One value at a time: what a colleague changes meanwhile on the same record is kept
  const set = k => async v => {
    try { const r = await api.patch(`/organizations/${o.id}`, { [k]: v }); setOrgs(r.data.organizations); toast.success('Organisation enregistrée'); return true; } catch (err) { return failed(err); }
  };
  const num = k => v => set(k)(v ? Number(v) : null);
  const remove = async () => {
    if (!await ask(`Supprimer l'organisation « ${o.name} » ? Ses contacts restent, sans organisation.`)) return;
    try { const r = await api.delete(`/organizations/${o.id}`); setOrgs(r.data.organizations); toast.success('Organisation supprimée'); navigate('/organisations'); } catch (err) { failed(err); }
  };
  const children = orgs.filter(x => x.parentId === o.id), parent = orgs.find(x => x.id === o.parentId);
  const tickets = { id: 'tickets', label: 'Tickets ouverts', count: o.openTickets, content: <OrgTickets id={o.id} /> };
  const tabs = !canManage ? [tickets] : [
    { id: 'apercu', label: 'Aperçu', content: <>
      <TextBlock title="Notes internes" value={o.notes} onSave={set('notes')} placeholder="Ce que l'équipe doit savoir sur ce client." />
      <FieldsBlock key={JSON.stringify(o.fields)} fields={o.fields} onSave={set('fields')} />
      {children.length > 0 && <section className={CARD}><h2 className="text-sm font-semibold text-ink-1">Sous-organisations</h2>
        <ul className="mt-2 space-y-1.5 text-sm">{children.map(c => <li key={c.id} className="flex gap-3"><Link to={`/organisations/${c.id}`} className="text-ink-1 hover:text-primary-light" translate="no">{c.name}</Link><span className="text-xs text-ink-3">{`${c.openTickets} ticket(s) ouvert(s)`}</span></li>)}</ul></section>}
    </> },
    tickets,
    { id: 'contacts', label: 'Contacts', count: o.contacts, content: <OrgContacts id={o.id} /> },
    { id: 'contrats', label: 'Contrats', content: <section className={CARD}><ContractsPanel orgId={o.id} /></section> },
    { id: 'portail', label: 'Portail', content: <OrgPortalPanel orgId={o.id} /> },
    { id: 'activite', label: 'Activité', content: <ActivityTab url={`/organizations/${o.id}/activity`} /> },
  ];
  const parents = [{ value: '', label: 'Aucune' }, ...orgs.filter(x => !x.parentId && x.id !== o.id).map(x => ({ value: x.id, label: x.name }))];
  return (
    <RecordPage list="/organisations" listLabel="Organisations" icon={Building2} title={o.name} maxTitle={100} onTitle={canManage ? set('name') : undefined}
      subtitle={parent ? `Sous-organisation de ${parent.name}` : undefined} tabs={tabs}
      actions={canManage && <>
        <a href={`/api/organizations/${o.id}/report`} className={SECONDARY}><FileText size={13} aria-hidden="true" />Rapport du mois dernier (PDF)</a>
        <button type="button" onClick={remove} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={13} aria-hidden="true" />Supprimer</button></>}
      side={<>
        <Property label="Contacts">{o.contacts}</Property>
        <Property label="Tickets ouverts">{o.openTickets}</Property>
        {canManage && <>
          <Property label="Équipe" value={o.teamId} options={[{ value: '', label: 'Aucune' }, ...ctx.teams.map(t => ({ value: t.id, label: t.name }))]} onChange={num('teamId')} />
          <Property label="Responsable" value={o.managerId} options={[{ value: '', label: 'Personne' }, ...ctx.staff.map(s => ({ value: s.user_id, label: s.username }))]} onChange={v => set('managerId')(v || null)} />
          <Property label="Horaires" value={o.calendarId} options={[{ value: '', label: 'Ceux de l\'équipe ou de l\'espace' }, ...ctx.calendars.map(c => ({ value: c.id, label: c.name }))]} onChange={num('calendarId')} />
          <Property label="Parente" value={o.parentId} options={parents} onChange={children.length ? undefined : num('parentId')} />
          <div className="pt-3 border-t border-overlay/6 text-xs space-y-1">
            <p className="text-ink-3">Domaines d'adresse e-mail (rattachement automatique)</p>
            <EditableText label="Domaines" value={(o.domains || []).join(', ')} onSave={set('domains')} placeholder="acme.fr, acme.com" />
          </div>
          <div className="pt-3 border-t border-overlay/6 text-xs space-y-1">
            <p className="text-ink-3">Dans l'espace membre, qui voit les tickets de l'organisation</p>
            <select value={o.portalVisibility || 'none'} onChange={e => set('portalVisibility')(e.target.value)} aria-label="Qui voit les tickets de l'organisation" className={INPUT}>{VISIBILITY.map(v => <option key={v.value} value={v.value}>{v.label}</option>)}</select>
          </div>
          <label className={`flex items-start gap-2 pt-3 border-t border-overlay/6 text-xs text-ink-2 ${o.managerId ? 'cursor-pointer' : 'opacity-60'}`}>
            <input type="checkbox" checked={!!o.monthlyReport && !!o.managerId} disabled={!o.managerId} onChange={e => set('monthlyReport')(e.target.checked)} className="accent-primary mt-0.5" />
            Envoyer chaque mois le rapport de l'organisation à son responsable (e-mail, le 1er du mois)
          </label>
        </>}
      </>} />
  );
}

function NewOrg({ orgs, setOrgs, onCancel }) {
  const navigate = useNavigate();
  const [o, setO] = useState({ name: '', domains: '', parentId: '' });
  const [busy, setBusy] = useState(false);
  const create = async e => {
    e.preventDefault(); setBusy(true);
    try { const r = await api.post('/organizations', { ...o, parentId: o.parentId ? Number(o.parentId) : null, portalVisibility: 'none' }); setOrgs(r.data.organizations); toast.success('Organisation créée'); navigate(`/organisations/${r.data.id}`); }
    catch (err) { failed(err); setBusy(false); }
  };
  return (
    <form onSubmit={create} className={`${CARD} space-y-2 max-w-2xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Nouvelle organisation</h2>
      <input autoFocus value={o.name} onChange={e => setO({ ...o, name: e.target.value })} maxLength={100} placeholder="Acme" aria-label="Nom de l'organisation" className={INPUT} />
      <input value={o.domains} onChange={e => setO({ ...o, domains: e.target.value })} placeholder="acme.fr, acme.com" aria-label="Domaines d'adresse e-mail" className={INPUT} />
      <select value={o.parentId} onChange={e => setO({ ...o, parentId: e.target.value })} aria-label="Organisation parente" className={INPUT}>
        <option value="">Pas de parente</option>{orgs.filter(x => !x.parentId).map(p => <option key={p.id} value={p.id}>{`Sous-organisation de ${p.name}`}</option>)}
      </select>
      <div className="flex gap-1.5"><button type="submit" disabled={busy || !o.name.trim()} className={PRIMARY}>Créer l'organisation</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}

function ImportOrgs({ setOrgs, onClose }) {
  const [csv, setCsv] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { data: r } = await api.post('/organizations/import', { csv });
      setOrgs(r.organizations);
      toast.success(`${r.created} créée(s), ${r.updated} mise(s) à jour`);
      if (r.errors.length) toast.error(r.errors.join('\n'), { duration: 8000 }); else onClose();
    } catch (err) { failed(err); } finally { setBusy(false); }
  };
  return (
    <section className={`${CARD} space-y-2 max-w-2xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Importer</h2>
      <p className="text-xs text-ink-3">Une organisation par ligne : <code className="px-1 rounded bg-overlay/6">nom;domaines</code> (domaines séparés par des virgules). Une organisation qui existe déjà garde ses réglages et gagne les domaines.</p>
      <textarea autoFocus value={csv} onChange={e => setCsv(e.target.value)} rows={4} placeholder={'nom;domaines\nAcme;acme.fr, acme.com\nGlobex;globex.fr'} aria-label="Organisations à importer" className={`${INPUT} font-mono`} />
      <div className="flex gap-1.5"><button type="button" onClick={run} disabled={busy || !csv.trim()} className={PRIMARY}>Importer</button><button type="button" onClick={onClose} className={SECONDARY}>Annuler</button></div>
    </section>
  );
}

export default function Organizations() {
  const { id } = useParams();
  const { user } = useAuth();
  const [orgs, setOrgs] = useState(null);
  const [ctx, setCtx] = useState({ teams: [], staff: [], calendars: [] });
  const [panel, setPanel] = useState(null);
  const canManage = user?.role === 'fondateur' || !!user?.permissions?.includes('manage_settings');
  useEffect(() => {
    api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => setOrgs(false));
    Promise.all([api.get('/teams'), api.get('/tickets/staff'), api.get('/calendars')].map(p => p.catch(() => ({ data: null }))))
      .then(([t, s, c]) => setCtx({ teams: t.data || [], staff: s.data || [], calendars: c.data?.calendars || [] }));
  }, []);
  const { columns, filters } = useMemo(() => {
    const nameOf = pid => (orgs || []).find(x => x.id === pid)?.name || '';
    const team = o => ctx.teams.find(t => t.id === o.teamId)?.name || '', manager = o => ctx.staff.find(s => s.user_id === o.managerId)?.username || '';
    return {
      columns: [
        // A sub-organisation follows its parent
        { id: 'name', label: 'Organisation', text: o => o.name, sort: o => (o.parentId ? `${nameOf(o.parentId)} ${o.name}` : o.name), render: o => <span translate="no">{o.parentId && <span className="font-normal text-ink-3">{`${nameOf(o.parentId)} › `}</span>}{o.name}</span> },
        { id: 'tickets', label: 'Tickets ouverts', text: o => String(o.openTickets), sort: o => o.openTickets },
        { id: 'contacts', label: 'Contacts', text: o => String(o.contacts), sort: o => o.contacts },
        ...(canManage ? [
          { id: 'domains', label: 'Domaines', text: o => (o.domains || []).join(', ') },
          { id: 'team', label: 'Équipe', text: team },
          { id: 'manager', label: 'Responsable', text: manager },
          { id: 'hours', label: 'Horaires', text: o => ctx.calendars.find(c => c.id === o.calendarId)?.name || '', off: true },
        ] : []),
      ],
      filters: [
        { id: 'tickets', label: 'Tickets', options: [{ value: 'oui', label: 'Avec des tickets ouverts' }, { value: 'non', label: 'Sans ticket ouvert' }], match: (o, v) => (o.openTickets > 0) === (v === 'oui') },
        ...(canManage ? [
          { id: 'equipe', label: 'Équipe', options: [{ value: 'aucune', label: 'Aucune' }, ...ctx.teams.map(t => ({ value: String(t.id), label: t.name }))], match: (o, v) => (v === 'aucune' ? !o.teamId : String(o.teamId) === v) },
          { id: 'responsable', label: 'Responsable', options: [{ value: 'aucun', label: 'Personne' }, ...ctx.staff.map(s => ({ value: s.user_id, label: s.username }))], match: (o, v) => (v === 'aucun' ? !o.managerId : o.managerId === v) },
        ] : []),
      ],
    };
  }, [orgs, ctx, canManage]);
  if (orgs === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (orgs === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  if (id) return <Detail key={id} {...{ id, orgs, ctx, setOrgs, canManage }} />;
  const each = (field, clean) => async (list, v) => {
    await eachRow(list, o => api.patch(`/organizations/${o.id}`, { [field]: clean(v) }));
    await api.get('/organizations').then(x => setOrgs(x.data)).catch(() => {});
  };
  const actions = canManage ? [
    { id: 'team', label: 'Confier à l\'équipe', options: filters[1].options, run: each('teamId', v => (v === 'aucune' ? null : Number(v))) },
    { id: 'manager', label: 'Changer le responsable', options: filters[2].options, run: each('managerId', v => (v === 'aucun' ? null : v)) },
  ] : [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-xl font-bold text-ink-1">Organisations</h1><p className="text-xs text-ink-3">Les sociétés clientes, services ou sites de tes contacts.</p></div>
        {canManage && !panel && <div className="flex gap-1.5">
          <button type="button" onClick={() => setPanel('import')} className={SECONDARY}><Upload size={13} aria-hidden="true" />Importer</button>
          <button type="button" onClick={() => setPanel('new')} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvelle organisation</button></div>}
      </div>
      {panel === 'new' && <NewOrg orgs={orgs} setOrgs={setOrgs} onCancel={() => setPanel(null)} />}
      {panel === 'import' && <ImportOrgs setOrgs={setOrgs} onClose={() => setPanel(null)} />}
      <DataList id="organizations" label="Organisations" rows={orgs} columns={columns} filters={filters} actions={actions} href={o => `/organisations/${o.id}`} searchLabel="Chercher une organisation" defaultSort="name:asc"
        empty="Aucune organisation. Crée la première : ses contacts la rejoignent par le domaine de leur adresse e-mail." />
    </div>
  );
}
