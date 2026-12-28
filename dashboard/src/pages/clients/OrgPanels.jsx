import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import ObjectPicker, { INPUT } from '../../components/ObjectPicker';
import Badge from '../../components/Badge';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { fmtDate, fmtDay } from '../../utils/format';

// The page of an organisation (v20.1, pages/Organizations.jsx): at a glance, its contacts and their
// roles, its e-mail domains with what they would change
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const TITLE = 'text-sm font-semibold text-ink-1';
const LINK = 'tap text-xs text-primary-light hover:underline';
const fail = err => toast.error(err.response?.data?.error || 'Erreur');
const profile = v => `/profils/${encodeURIComponent(v)}`;

function Figure({ label, value, note, tone = '' }) {
  return <div className="min-w-0"><dt className="text-xs text-ink-3">{label}</dt><dd className={`mt-0.5 text-lg font-bold tabular-nums ${tone || 'text-ink-1'}`}>{value}{note && <span className="block text-xs font-normal text-ink-3">{note}</span>}</dd></div>;
}

export function OrgGlance({ org }) {
  const [d, setD] = useState(null);
  useEffect(() => { api.get(`/organizations/${org.id}/overview`).then(r => setD(r.data?.figures ? r.data : false)).catch(() => setD(false)); }, [org.id, org.managerId, org.portalVisibility]);
  if (d === null) return <div className={CARD}><Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (d === false) return <p className="text-sm text-ink-3">Indisponible.</p>;
  const f = d.figures, k = d.contract, ending = k?.endsOn ? Math.ceil((new Date(`${k.endsOn}T23:59:59`) - Date.now()) / 864e5) : null;
  const watch = [
    !org.managerId && ['manager', 'Personne dans l\'équipe ne suit cette organisation : choisis son responsable dans les propriétés.'],
    d.unread && ['unread', 'Ses tickets sont réservés à ses responsables côté client, et aucun n\'est désigné.', 'contacts', 'Désigner une personne'],
    f.late > 0 && ['late', `${f.late} ticket(s) en retard sur leur objectif.`],
    k && k.percent >= 80 && ['quota', `Contrat utilisé à ${k.percent} %.`, 'contrats', 'Voir le contrat'],
    ending !== null && ending <= 30 && ['end', `Le contrat se termine dans ${Math.max(0, ending)} jour(s).`, 'contrats', 'Voir le contrat'],
  ].filter(Boolean);
  const unit = k?.kind === 'hours' ? ' h' : '';
  return (
    <>
      {watch.length > 0 && <ul aria-label="À regarder" className="rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-2 divide-y divide-amber-500/15">{watch.map(([id, text, tab, label]) => (
        <li key={id} className="flex flex-wrap items-center gap-2 py-2 text-sm text-ink-1"><AlertTriangle size={14} className="text-amber-400 shrink-0" aria-hidden="true" /><span className="flex-1 min-w-40">{text}</span>{tab && <Link to={`?onglet=${tab}`} className={LINK}>{label}</Link>}</li>))}</ul>}
      <dl className={`${CARD} grid grid-cols-2 sm:grid-cols-4 gap-4`}>
        <Figure label="Tickets ouverts" value={f.open} note={f.late ? `dont ${f.late} en retard` : undefined} />
        <Figure label="Ouverts en 30 jours" value={f.month} note={`${f.before} les 30 jours d'avant`} />
        <Figure label="Délai moyen, 90 jours" value={f.hours == null ? '—' : `${f.hours} h`} />
        <Figure label="Note moyenne, 90 jours" value={f.rating ?? '—'} note={f.ratings ? `${f.ratings} avis` : undefined} />
      </dl>
      <div className="grid gap-4 md:grid-cols-2">
        <section className={`${CARD} space-y-2`} aria-labelledby="org-contrat">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="org-contrat" className={TITLE}>Contrat en cours</h2><Link to="?onglet=contrats" className={LINK}>Tous les contrats</Link></div>
          {!k ? <p className="text-sm text-ink-3">Aucun.</p> : <>
            <Link to={`/contrats/${k.id}`} className="block text-sm text-ink-1 hover:text-primary-light" translate="no">{k.name}</Link>
            {k.kind === 'unlimited' ? <p className="text-xs text-ink-2">Support illimité</p> : <>
              <p className="text-xs text-ink-2">{`${Math.round(k.used * 10) / 10}${unit} sur ${k.quota}${unit}`}</p>
              <span className="block h-1.5 rounded bg-overlay/8 overflow-hidden" aria-hidden="true"><span className={`block h-full ${k.percent >= 100 ? 'bg-red-400' : k.percent >= 80 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, k.percent || 0)}%` }} /></span></>}
            <p className="text-xs text-ink-3">{k.endsOn ? `Jusqu'au ${fmtDay(`${k.endsOn}T12:00:00`)}` : 'Sans date de fin'}{k.inherited && <span> · Celui de l'organisation parente</span>}</p></>}
        </section>
        <section className={`${CARD} space-y-2`} aria-labelledby="org-cles">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="org-cles" className={TITLE}>Personnes clés chez le client</h2><Link to="?onglet=contacts" className={LINK}>Tous les contacts</Link></div>
          {!d.people.length ? <p className="text-sm text-ink-3">Aucune désignée.</p> : <ul className="space-y-1.5 text-sm">{d.people.map(p => <li key={p.id} className="flex flex-wrap items-center gap-x-2"><Link to={profile(p.identity)} translate="no" className="text-ink-1 hover:text-primary-light">{p.name}</Link><span className="text-xs text-ink-3">{p.admin ? 'Administrateur délégué' : 'Responsable côté client'}</span></li>)}</ul>}
        </section>
      </div>
      {d.tickets.length > 0 && <section className={CARD} aria-labelledby="org-ouverts">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="org-ouverts" className={TITLE}>Derniers échanges</h2><Link to="?onglet=tickets" className={LINK}>Tous ses tickets ouverts</Link></div>
        <ul className="mt-1 divide-y divide-overlay/5">{d.tickets.map(t => <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"><Link to={`/tickets/${t.id}`} translate="no" className="min-w-40 flex-1 truncate text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>{['urgent', 'low'].includes(t.priority) && <Badge variant={t.priority} />}<span className="text-xs text-ink-3 truncate max-w-32" translate="no">{t.by}</span><time className="text-xs text-ink-3 whitespace-nowrap">{fmtDate(t.lastAt)}</time></li>)}</ul>
      </section>}
    </>
  );
}

// Its contacts: who, by which way they came, and what each may do in the member space
export function OrgContacts({ org }) {
  const [list, setList] = useState(null);
  const load = () => api.get(`/organizations/${org.id}/contacts`).then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList(false));
  useEffect(() => { load(); }, [org.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (!list) return <p className="text-sm text-ink-3">Indisponible.</p>;
  const put = (identity, body, said) => api.put(`/profiles/${encodeURIComponent(identity)}/organization`, body).then(() => { toast.success(said); return load(); }).catch(fail);
  const search = q => api.get('/profiles', { params: { q } }).then(r => (r.data?.members || []).filter(m => m.contact_id && !list.some(c => c.id === m.contact_id)).slice(0, 8).map(m => ({ id: m.contact_id, member: m.member_id, name: m.tag, detail: [m.email, m.org_name].filter(Boolean).join(' · ') })));
  const role = (c, key, field, label) => <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={!!Number(c[key])} onChange={e => put(c.identity, { [field]: e.target.checked }, 'Contact mis à jour')} className="accent-primary" />{label}<span className="sr-only" translate="no">{` ${c.display_name}`}</span></label>;
  return (
    <section className={`${CARD} space-y-3`}>
      <div className="max-w-md space-y-1"><ObjectPicker search={search} label="Rattacher un contact" placeholder="Rattacher un contact : nom ou adresse" onPick={m => m && put(m.member, { organizationId: org.id }, 'Contact rattaché')} /></div>
      {list.length === 0 && <p className="text-sm text-ink-3">Aucun contact. Un contact rejoint l'organisation par le domaine de son adresse e-mail, ou à la main depuis sa fiche.</p>}
      {list.length > 0 && <p className="text-xs text-ink-3">Le responsable voit tous les tickets de l'organisation dans l'espace client ; l'administrateur délégué en gère les contacts.</p>}
      <ul className="divide-y divide-overlay/5">{list.map(c => (
        <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5 text-sm">
          <span className="flex-1 min-w-48"><Link to={profile(c.identity)} className="text-ink-1 hover:text-primary-light" translate="no">{c.display_name}</Link>{c.email && <span className="block text-xs text-ink-3 wrap-anywhere" translate="no">{c.email}</span>}</span>
          {!!Number(c.org_manual) && <span className="text-xs text-ink-3">rattaché à la main</span>}
          {org.portalVisibility === 'manager' && role(c, 'org_portal_manager', 'portalManager', 'Responsable')}
          {role(c, 'org_admin', 'orgAdmin', 'Administrateur délégué')}
        </li>))}</ul>
    </section>
  );
}

// What the domains typed would change among the contacts, before they are saved
export function DomainEffect({ orgId = 0, domains }) {
  const [e, setE] = useState(null);
  useEffect(() => {
    setE(null);
    let live = true;
    const t = setTimeout(() => api.get(`/organizations/${orgId}/domain-effect`, { params: { domains } }).then(r => { if (live) setE(Array.isArray(r.data?.domains) ? r.data : null); }).catch(() => {}), 300);
    return () => { live = false; clearTimeout(t); };
  }, [orgId, domains]);
  if (!e) return null;
  const lines = [
    e.join > 0 && `${e.join} contact(s) rejoindront l'organisation.`,
    e.moved > 0 && `${e.moved} d'entre eux viennent d'une autre organisation.`,
    e.leave > 0 && `${e.leave} contact(s) la quitteront.`,
    !e.join && !e.leave && e.domains.length > 0 && 'Aucun contact actuel n\'est concerné.',
  ].filter(Boolean);
  return (
    <div role="status" className="space-y-1 text-xs text-ink-2">
      {lines.map(l => <p key={l}>{l}</p>)}
      {e.taken.map(t => <p key={t.domain} className="text-amber-400">{`${t.domain} appartient déjà à ${t.organization}.`}</p>)}
      {e.publicOnes.length > 0 && <p className="text-amber-400">{`${e.publicOnes.join(', ')} : une messagerie publique ne désigne pas une société.`}</p>}
    </div>
  );
}

export function DomainsEditor({ org, onSave }) {
  const kept = (org.domains || []).join(', ');
  const [text, setText] = useState(null);
  const [busy, setBusy] = useState(false);
  if (text === null) return (
    <div className="flex flex-wrap items-center gap-2"><span className={`flex-1 min-w-0 wrap-anywhere ${kept ? 'text-ink-1' : 'text-ink-3'}`} translate={kept ? 'no' : undefined}>{kept || 'Aucun'}</span>
      <button type="button" onClick={() => setText(kept)} className={LINK}>Modifier les domaines</button></div>
  );
  return (
    <form onSubmit={async e => { e.preventDefault(); setBusy(true); const ok = await onSave(text); setBusy(false); if (ok !== false) setText(null); }} className="space-y-2">
      <input autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="acme.fr, acme.com" aria-label="Domaines" className={INPUT} />
      {text.trim() !== kept && <DomainEffect orgId={org.id} domains={text} />}
      <div className="flex gap-1.5"><button type="submit" disabled={busy} className={PRIMARY}>Enregistrer</button><button type="button" onClick={() => setText(null)} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}
