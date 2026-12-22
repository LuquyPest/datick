import React, { useEffect, useState } from 'react';
import { Megaphone, CheckCircle2, Users, Loader2, Pencil, ChevronDown, ChevronRight, Send, Link2, X, History } from 'lucide-react';
import { useAuth } from '../App';
import StatusPageSettings from '../components/StatusPageSettings';
import IncidentReview from '../components/IncidentReview';
import api from '../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../utils/confirmToast';
import { fmtDate } from '../utils/format';

const FIELD = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary transition-colors';
const EMPTY = { title: '', message: '', subjects: [], notifyOnResolve: true, public: false, state: 'investigating', organizationIds: [], serviceIds: [], componentIds: [] };
// v12 (ROADMAP 3.2): the state of an open incident, then « resolved »
const STATES = { investigating: 'Recherche en cours', identified: 'Cause identifiée', monitoring: 'Correctif en surveillance', resolved: 'Résolu' };
const STATE_CLASS = { investigating: 'bg-red-500/10 text-red-300 border-red-500/25', identified: 'bg-amber-500/10 text-amber-300 border-amber-500/25', monitoring: 'bg-sky-500/10 text-sky-300 border-sky-500/25', resolved: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25' };
const StateBadge = ({ state }) => <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${STATE_CLASS[state] || STATE_CLASS.investigating}`}>{STATES[state] || STATES.investigating}</span>;

// Chips to choose several items (subjects, organisations, services, components)
function Chips({ legend, hint, items, value, onChange }) {
  if (!items.length) return null;
  const toggle = id => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
  return (
    <fieldset>
      <legend className="text-sm text-ink-2 font-medium mb-1.5">{legend} {hint && <span className="text-ink-4 font-normal">{hint}</span>}</legend>
      <div className="flex flex-wrap gap-2">
        {items.map(it => (
          <button key={it.id} type="button" onClick={() => toggle(it.id)} aria-pressed={value.includes(it.id)}
            className={`px-2.5 py-1 rounded-lg text-xs border ${value.includes(it.id) ? 'bg-primary/15 border-primary/40 text-primary-light' : 'bg-surface border-overlay/8 text-ink-3 hover:text-ink-1'}`}>
            {it.name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// One line of the timeline
function eventText(u) {
  const p = u.propagated || {};
  switch (u.kind) {
    case 'opened': return 'Incident ouvert';
    case 'state': return `État : ${STATES[u.state] || u.state}`;
    case 'edited': return 'Incident modifié';
    case 'linked': return u.ticketId ? `Ticket #${u.ticketId} lié` : `${u.message} ticket(s) ouverts concernés liés`;
    case 'unlinked': return `Ticket #${u.ticketId} retiré`;
    case 'resolved': return `Incident résolu · ${p.members || 0} membre(s) prévenu(s)`;
    default: return `Mise à jour · ${p.tickets || 0} ticket(s), ${p.members || 0} demandeur(s)${u.public ? `, page de statut (${p.subscribers || 0} abonné(s))` : ''}`;
  }
}

function Timeline({ updates }) {
  if (!updates?.length) return null;
  return (
    <section aria-label="Chronologie" className="space-y-2">
      <h4 className="text-xs font-semibold text-ink-2 inline-flex items-center gap-1.5"><History size={12} aria-hidden="true" /> Chronologie</h4>
      <ol className="border-l border-overlay/10 ml-1.5 space-y-2.5">
        {updates.map(u => (
          <li key={u.id} className="pl-3 relative text-xs">
            <span className="absolute -left-[4.5px] top-1.5 w-2 h-2 rounded-full bg-overlay/30" aria-hidden="true" />
            <p className="text-ink-2"><span className="font-medium text-ink-1">{eventText(u)}</span> <span className="text-ink-4">{`· ${fmtDate(u.createdAt)} · ${u.authorTag || '—'}`}</span></p>
            {u.message && !['linked', 'edited'].includes(u.kind) && <p className="text-ink-3 whitespace-pre-wrap mt-0.5">{u.message}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

// The detail of an incident: post an update, its tickets, its timeline
function IncidentDetail({ inc, canManage, onChange }) {
  const [d, setD] = useState(null);
  const [upd, setUpd] = useState({ message: '', state: inc.state, toTickets: true, toStatusPage: !!inc.public });
  const [ticketNo, setTicketNo] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api.get(`/incidents/${inc.id}`).then(r => setD(r.data)).catch(() => setD(false));
  useEffect(() => { load(); }, [inc.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn, ok) => { setBusy(true); let done = false; try { const r = await fn(); toast.success(typeof ok === 'function' ? ok(r.data) : ok); done = true; load(); onChange(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); return done; };
  const post = () => run(() => api.post(`/incidents/${inc.id}/updates`, upd), r => `Mise à jour diffusée · ${r.tickets} ticket(s), ${r.members} demandeur(s)`).then(ok => ok && setUpd(u => ({ ...u, message: '' })));
  if (d === null) return <div className="h-16 rounded-xl bg-overlay/2.5 animate-pulse" />;
  if (d === false) return <p className="text-xs text-red-400">Erreur</p>;
  const open = !d.resolved_at;
  return (
    <div className="space-y-4 border-t border-overlay/6 pt-3">
      {!open && <IncidentReview inc={inc} canManage={canManage} />}
      {open && canManage && (
        <section aria-label="Diffuser une mise à jour" className="space-y-2">
          <h4 className="text-xs font-semibold text-ink-2">Diffuser une mise à jour</h4>
          <textarea value={upd.message} onChange={e => setUpd(u => ({ ...u, message: e.target.value }))} maxLength={1500} rows={3} aria-label="Texte de la mise à jour"
            placeholder="Ce qui a changé, ce que les demandeurs peuvent faire en attendant" className={FIELD} />
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-2">
            <label className="inline-flex items-center gap-1.5">État
              <select value={upd.state} onChange={e => setUpd(u => ({ ...u, state: e.target.value }))} className="bg-surface border border-overlay/8 rounded-lg px-2 py-1 text-xs text-ink-1">
                {['investigating', 'identified', 'monitoring'].map(s => <option key={s} value={s}>{STATES[s]}</option>)}
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={upd.toTickets} onChange={e => setUpd(u => ({ ...u, toTickets: e.target.checked }))} />
              {`Répondre sur les ${d.openTickets} ticket(s) ouverts liés (les demandeurs sont prévenus)`}</label>
            <label className={`inline-flex items-center gap-1.5 ${d.public ? '' : 'opacity-50'}`}><input type="checkbox" disabled={!d.public} checked={upd.toStatusPage && d.public} onChange={e => setUpd(u => ({ ...u, toStatusPage: e.target.checked }))} />
              {d.public ? 'Publier sur la page de statut (ses abonnés sont prévenus)' : 'Non publié sur la page de statut'}</label>
          </div>
          <button type="button" onClick={post} disabled={busy || !upd.message.trim()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-white text-xs font-semibold disabled:opacity-50">
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} aria-hidden="true" />} Diffuser
          </button>
        </section>
      )}
      <section aria-label="Tickets liés" className="space-y-2">
        <h4 className="text-xs font-semibold text-ink-2">{`Tickets liés (${d.tickets})`}</h4>
        {open && canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <input value={ticketNo} onChange={e => setTicketNo(e.target.value.replace(/\D/g, ''))} inputMode="numeric" aria-label="Numéro du ticket à lier" placeholder="N° de ticket" className={`${FIELD} w-32`} />
            <button type="button" disabled={busy || !ticketNo} onClick={() => run(() => api.post(`/incidents/${inc.id}/tickets`, { ticketId: Number(ticketNo) }), 'Ticket lié').then(ok => ok && setTicketNo(''))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1 disabled:opacity-50"><Link2 size={12} aria-hidden="true" /> Lier</button>
            <button type="button" disabled={busy} onClick={() => run(() => api.post(`/incidents/${inc.id}/link-matching`), r => `${r.linked} ticket(s) lié(s)`)}
              title="Les tickets ouverts des sujets, organisations et services de l'incident"
              className="px-3 py-2 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1 disabled:opacity-50">Lier les tickets ouverts concernés</button>
          </div>
        )}
        {d.linked.length > 0 ? (
          <ul className="space-y-1">
            {d.linked.map(tk => (
              <li key={tk.id} className="flex items-center gap-2 text-xs">
                <a href={`/tickets/${tk.id}`} className="text-primary-light hover:underline">{`#${tk.id}`}</a>
                <span className="text-ink-2 truncate">{tk.subject || '—'}</span>
                <span className="text-ink-4">{tk.status === 'open' ? 'ouvert' : 'fermé'}{tk.source === 'manual' ? ' · lié à la main' : ''}</span>
                {open && canManage && <button type="button" onClick={() => run(() => api.delete(`/incidents/${inc.id}/tickets/${tk.id}`), 'Ticket retiré')} aria-label={`Retirer le ticket #${tk.id} de l'incident`} className="ml-auto p-1 rounded text-ink-4 hover:text-red-400"><X size={12} /></button>}
              </li>
            ))}
          </ul>
        ) : <p className="text-xs text-ink-4">Aucun ticket lié.</p>}
        {d.hidden > 0 && <p className="text-[11px] text-ink-4">{`${d.hidden} autre(s) ticket(s) que tu ne vois pas`}</p>}
      </section>
      <Timeline updates={d.updates} />
    </div>
  );
}

// Known issues: their message is sent to every new ticket while they are open
export default function Incidents() {
  const { user } = useAuth();
  const canManage = user?.role === 'fondateur' || user?.permissions?.includes('manage_settings');
  const [list, setList] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [scope, setScope] = useState({ orgs: [], services: [], components: [] });
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [resolveMsg, setResolveMsg] = useState({});
  // ?incident=ID (ticket view → Incidents): that incident's follow-up open
  const [expanded, setExpanded] = useState(() => { const id = Number(new URLSearchParams(window.location.search).get('incident')); return id ? { [id]: true } : {}; });

  const load = () => api.get('/incidents').then(r => setList(r.data)).catch(() => setList([]));
  useEffect(() => {
    load();
    api.get('/config').then(r => setSubjects(r.data.ticketSubjects || [])).catch(() => {});
    // v12: what an incident can touch
    Promise.all([api.get('/organizations'), api.get('/catalog'), api.get('/status-page')].map(p => p.catch(() => ({ data: null })))).then(([o, c, s]) => setScope({
      orgs: Array.isArray(o.data) ? o.data.map(x => ({ id: x.id, name: x.parentId ? `↳ ${x.name}` : x.name })) : [],
      services: (c.data?.services || []).map(x => ({ id: x.id, name: x.name })),
      components: (s.data?.components || []).map(x => ({ id: x.id, name: x.name })),
    }));
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const body = { ...form, subjects: form.subjects.length ? form.subjects : null };
      if (!editing) delete body.state;
      if (editing) await api.patch(`/incidents/${editing}`, body);
      else await api.post('/incidents', body);
      toast.success(editing ? 'Incident modifié' : 'Incident ouvert : il sera annoncé à chaque nouveau ticket concerné');
      setForm(EMPTY); setEditing(null); load();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };

  const resolve = async (inc) => {
    if (!await confirmToast(`Marquer « ${inc.title} » comme résolu ?${inc.notify_on_resolve && inc.members ? ` Les ${inc.members} membre(s) touché(s) seront prévenus.` : ''}`)) return;
    try {
      const { data } = await api.post(`/incidents/${inc.id}/resolve`, { message: resolveMsg[inc.id] || '' });
      toast.success(`Incident résolu${data.notified ? ` · ${data.notified} membre(s) prévenu(s)` : ''}`);
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const edit = inc => {
    setEditing(inc.id);
    setForm({ title: inc.title, message: inc.message, subjects: inc.subjects || [], notifyOnResolve: inc.notify_on_resolve, public: !!Number(inc.public), state: inc.state || 'investigating',
      organizationIds: inc.organization_ids || [], serviceIds: inc.service_ids || [], componentIds: inc.component_ids || [] });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const open = list?.filter(i => !i.resolved_at) || [];
  const past = list?.filter(i => i.resolved_at) || [];
  const names = (all, idList) => all.filter(x => idList?.includes(x.id)).map(x => x.name.replace(/^↳ /, ''));
  const scopeText = inc => [
    inc.subjects?.length ? `sujets : ${inc.subjects.join(', ')}` : null,
    inc.organization_ids?.length ? `organisations : ${names(scope.orgs, inc.organization_ids).join(', ')}` : null,
    inc.service_ids?.length ? `services : ${names(scope.services, inc.service_ids).join(', ')}` : null,
  ].filter(Boolean).join(' · ') || 'tous les tickets';
  const toggle = id => setExpanded(x => ({ ...x, [id]: !x[id] }));

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Incidents</h1>
      </div>
      <StatusPageSettings canManage={canManage} />

      <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-ink-2">{editing ? 'Modifier l\'incident' : 'Nouvel incident'}</h2>
        <label className="block">
          <span className="text-sm text-ink-2 font-medium block mb-1">Titre</span>
          <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} maxLength={120} placeholder="Paiements par carte indisponibles" className={FIELD} />
        </label>
        <label className="block">
          <span className="text-sm text-ink-2 font-medium block mb-1">Message aux membres</span>
          <textarea value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))} maxLength={1500} rows={3}
            placeholder="Message" className={FIELD} />
        </label>
        {editing && (
          <label className="block">
            <span className="text-sm text-ink-2 font-medium block mb-1">État</span>
            <select value={form.state} onChange={e => setForm(f => ({ ...f, state: e.target.value }))} className={FIELD}>
              {['investigating', 'identified', 'monitoring'].map(s => <option key={s} value={s}>{STATES[s]}</option>)}
            </select>
          </label>
        )}
        <Chips legend="Sujets concernés" hint="(aucun coché = tous les tickets)" items={subjects.map(s => ({ id: s, name: s }))} value={form.subjects} onChange={v => setForm(f => ({ ...f, subjects: v }))} />
        <Chips legend="Organisations touchées" hint="(et leurs sous-organisations)" items={scope.orgs} value={form.organizationIds} onChange={v => setForm(f => ({ ...f, organizationIds: v }))} />
        <Chips legend="Services touchés" hint="(catalogue de services)" items={scope.services} value={form.serviceIds} onChange={v => setForm(f => ({ ...f, serviceIds: v }))} />
        <Chips legend="Composants de la page de statut" hint="(montrés avec l'incident publié)" items={scope.components} value={form.componentIds} onChange={v => setForm(f => ({ ...f, componentIds: v }))} />
        <p className="text-[11px] text-ink-4">Chaque critère choisi restreint les tickets annoncés : un ticket doit correspondre à tous.</p>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={form.notifyOnResolve} onChange={e => setForm(f => ({ ...f, notifyOnResolve: e.target.checked }))} />
          Prévenir les membres touchés quand l'incident est résolu
        </label>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={!!form.public} onChange={e => setForm(f => ({ ...f, public: e.target.checked }))} />
          Publier sur la page de statut (titre et message seulement ; ses abonnés sont prévenus)
        </label>
        <div className="flex gap-2">
          <button onClick={save} disabled={busy || !form.title.trim() || !form.message.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Megaphone size={14} />} {editing ? 'Enregistrer' : 'Ouvrir l\'incident'}
          </button>
          {editing && <button onClick={() => { setEditing(null); setForm(EMPTY); }} className="px-4 py-2 rounded-lg text-sm text-ink-3 hover:text-ink-1">Annuler</button>}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-ink-2">En cours</h2>
        {!list && <div className="h-20 rounded-2xl bg-overlay/2.5 animate-pulse" />}
        {list && !open.length && <p className="text-sm text-ink-4">Aucun incident en cours.</p>}
        {open.map(inc => (
          <article key={inc.id} className="bg-surface-card border border-amber-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start gap-3">
              <Megaphone size={16} className="text-amber-400 mt-0.5" />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-ink-1 flex flex-wrap items-center gap-2">{inc.title} <StateBadge state={inc.state} /></h3>
                <p className="text-xs text-ink-2 mt-1 whitespace-pre-wrap">{inc.message}</p>
                <p className="text-[11px] text-ink-4 mt-1.5">
                  Ouvert par {inc.created_by_tag} le {fmtDate(inc.created_at)} · {scopeText(inc)}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-400 text-xs font-semibold">
                <Users size={12} /> {inc.members} membre(s) touché(s)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input value={resolveMsg[inc.id] || ''} onChange={e => setResolveMsg(m => ({ ...m, [inc.id]: e.target.value }))}
                aria-label="Message de résolution" placeholder={inc.notify_on_resolve ? 'Message de résolution (optionnel)' : 'Les membres ne seront pas prévenus'}
                disabled={!inc.notify_on_resolve} className={`${FIELD} flex-1 min-w-48`} />
              <button onClick={() => toggle(inc.id)} aria-expanded={!!expanded[inc.id]} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1">
                {expanded[inc.id] ? <ChevronDown size={12} /> : <ChevronRight size={12} />} {`Suivi (${inc.openTickets} ticket(s) ouverts)`}
              </button>
              {canManage && <button onClick={() => edit(inc)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1"><Pencil size={12} /> Modifier</button>}
              {canManage && <button onClick={() => resolve(inc)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 text-xs font-semibold">
                <CheckCircle2 size={12} /> Résolu
              </button>}
            </div>
            {expanded[inc.id] && <IncidentDetail inc={inc} canManage={canManage} onChange={load} />}
          </article>
        ))}
      </section>

      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-ink-2">Résolus</h2>
          <ul className="space-y-2">
            {past.map(inc => (
              <li key={inc.id} className="bg-surface-card border border-overlay/6 rounded-xl px-4 py-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <CheckCircle2 size={13} className="text-emerald-400" />
                  <span className="text-ink-1 font-medium">{inc.title}</span>
                  <span className="text-ink-4">{fmtDate(inc.created_at)} → {fmtDate(inc.resolved_at)}{inc.resolved_by_tag ? ` · ${inc.resolved_by_tag}` : ''}</span>
                  <span className="ml-auto text-ink-3">{inc.members} membre(s) · {inc.tickets} ticket(s)</span>
                  <button onClick={() => toggle(inc.id)} aria-expanded={!!expanded[inc.id]} className="inline-flex items-center gap-1 text-ink-3 hover:text-ink-1">
                    {expanded[inc.id] ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Revue et chronologie
                  </button>
                </div>
                {expanded[inc.id] && <IncidentDetail inc={inc} canManage={canManage} onChange={load} />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
