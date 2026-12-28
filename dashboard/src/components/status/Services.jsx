import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import api from '../../api';
import { ask } from '../../utils/ask';
import { INPUT } from '../ObjectPicker';
import { PRIMARY, SECONDARY } from '../RecordPage';
import SortableList, { moved } from '../SortableList';
import { Pill } from '../StageTrack';
import MailPreview from './MailPreview';
import { STATE_TONES, STATUS_LABELS, lang } from './words';

// The services of the status page (v23.3): their order, group and description, the state of each with
// what holds it, and what the subscribers would receive before it changes. One thing open at a time.
const LABEL = 'block text-xs text-ink-3';

function Details({ c, groups, onSave, onCancel, busy }) {
  const [f, setF] = useState({ name: c?.name || '', group: c?.group || '', description: c?.description || '' });
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  return (
    <form onSubmit={e => { e.preventDefault(); onSave(f); }} aria-label={c ? `Modifier « ${c.name} »` : 'Nouveau service'} className="mt-2 space-y-2 rounded-xl bg-overlay/4 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LABEL}>Nom<input autoFocus value={f.name} onChange={set('name')} maxLength={80} placeholder="Site web, Messagerie…" className={`${INPUT} mt-1`} /></label>
        <label className={LABEL}>Groupe (facultatif)<input value={f.group} onChange={set('group')} maxLength={80} list="groupes-statut" className={`${INPUT} mt-1`} /></label>
      </div>
      <datalist id="groupes-statut">{groups.map(g => <option key={g} value={g} />)}</datalist>
      <label className={LABEL}>Description, visible sur la page<textarea value={f.description} onChange={set('description')} maxLength={300} rows={2} className={`${INPUT} mt-1`} /></label>
      <div className="flex flex-wrap gap-1.5"><button type="submit" disabled={busy || !f.name.trim()} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}

function ChangeState({ c, status, onDone, onCancel, busy }) {
  const [tell, setTell] = useState(false), [message, setMessage] = useState(''), [p, setP] = useState(null);
  const held = c.held.filter(h => h.status !== 'operational');
  useEffect(() => {
    if (!tell) return undefined;
    let on = true;
    const wait = setTimeout(() => api.post(`/status-page/components/${c.id}/preview`, { status, message, lang: lang() }).then(r => on && setP(r.data)).catch(() => {}), 300);
    return () => { on = false; clearTimeout(wait); };
  }, [tell, status, message, c.id]);
  return (
    <section aria-label={`Changer l'état de « ${c.name} »`} className="mt-2 space-y-2 rounded-xl bg-overlay/4 p-3 text-xs">
      <p className="flex flex-wrap items-center gap-1.5 text-ink-2"><Pill tone={STATE_TONES[c.base]}>{STATUS_LABELS[c.base]}</Pill><span aria-hidden="true">→</span><Pill tone={STATE_TONES[status]}>{STATUS_LABELS[status]}</Pill></p>
      {held.length > 0 && <p className="text-amber-300">Tant qu'un incident ou une maintenance tient cet état, la page montre le plus grave des deux.</p>}
      <label className="flex items-start gap-2 text-ink-2"><input type="checkbox" checked={tell} onChange={e => setTell(e.target.checked)} className="mt-0.5 shrink-0 accent-primary" /><span>Prévenir les abonnés par e-mail</span></label>
      {tell && <>
        <label className={LABEL}>Message (facultatif)<textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={1500} rows={2} className={`${INPUT} mt-1`} /></label>
        {p ? <MailPreview p={p} /> : <Loader2 size={14} className="animate-spin text-ink-4" aria-label="Chargement" />}
      </>}
      <div className="flex flex-wrap gap-1.5"><button type="button" disabled={busy || (tell && !p)} onClick={() => onDone({ status, expected: c.status, tell, message })} className={PRIMARY}>{tell && p?.subscribers ? 'Changer et prévenir' : 'Changer l\'état'}</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </section>
  );
}

export default function Services({ s, act, busy, canManage }) {
  const [open, setOpen] = useState(null); // { id, what: 'edit' | 'state', status } · { id: 0 }: a new one
  const [order, setOrder] = useState(null);
  const list = order ? order.map(id => s.components.find(c => c.id === id)).filter(Boolean) : s.components, groups = [...new Set(s.components.map(c => c.group).filter(Boolean))];
  const close = () => setOpen(null), done = async (call, ok) => { if (await act(call, ok)) close(); };
  const move = async (from, to) => {
    const ids = moved(list, from, to).map(c => c.id);
    setOrder(ids);
    try { await act(api.put('/status-page/components/order', { ids })); } finally { setOrder(null); }
  };
  const save = (c, f) => done(c ? api.put(`/status-page/components/${c.id}`, { ...f, expected: { name: c.name, group: c.group, description: c.description } }) : api.post('/status-page/components', f), 'Enregistré');
  const remove = async c => { if (await ask(`Supprimer « ${c.name} » ?`)) await act(api.delete(`/status-page/components/${c.id}`), 'Service supprimé'); };
  const line = c => (
    <div className="py-1 text-xs">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <div className="min-w-40 flex-1"><p className="text-sm font-medium text-ink-1 wrap-anywhere" translate="no">{c.name}</p>
          {(c.group || c.description) && <p className="text-ink-3 wrap-anywhere" translate="no">{[c.group, c.description].filter(Boolean).join(' · ')}</p>}</div>
        {canManage ? <select value={open?.id === c.id && open.what === 'state' ? open.status : c.status} onChange={e => setOpen(e.target.value === c.status && !c.held.length ? null : { id: c.id, what: 'state', status: e.target.value })} aria-label={`État de « ${c.name} »`} className={`${INPUT} w-40! ${STATE_TONES[c.status]}`}>
          {s.states.map(k => <option key={k} value={k}>{STATUS_LABELS[k]}</option>)}
        </select> : <Pill tone={STATE_TONES[c.status]}>{STATUS_LABELS[c.status]}</Pill>}
        {canManage && <span className="inline-flex">
          <button type="button" onClick={() => setOpen(open?.id === c.id && open.what === 'edit' ? null : { id: c.id, what: 'edit' })} aria-expanded={open?.id === c.id && open.what === 'edit'} aria-label={`Modifier « ${c.name} »`} title="Modifier" className="tap p-1.5 text-ink-3 hover:text-ink-1"><Pencil size={13} /></button>
          <button type="button" onClick={() => remove(c)} aria-label={`Supprimer « ${c.name} »`} title="Supprimer" className="tap p-1.5 text-ink-3 hover:text-red-400"><Trash2 size={13} /></button>
        </span>}
      </div>
      {c.held.map(h => <p key={`${h.type}${h.id}`} className="mt-1 text-ink-3 wrap-anywhere"><span>{STATUS_LABELS[h.status]}</span> : <span>{h.type === 'incident' ? 'tenu par l\'incident' : 'pendant la maintenance'}</span> {h.type === 'incident' ? <Link to={`/incidents/${h.id}`} className="text-primary-light underline" translate="no">{h.title}</Link> : <span translate="no">{h.title}</span>}</p>)}
      {open?.id === c.id && open.what === 'edit' && <Details c={c} groups={groups} busy={busy} onCancel={close} onSave={f => save(c, f)} />}
      {open?.id === c.id && open.what === 'state' && <ChangeState key={open.status} c={c} status={open.status} busy={busy} onCancel={close}
        onDone={b => done(api.patch(`/status-page/components/${c.id}/status`, b), r => (r.told ? `État changé · ${r.told} abonné(s) prévenu(s)` : 'État changé'))} />}
    </div>
  );
  return (
    <div className="space-y-3">
      {!list.length && <p className="text-sm text-ink-3">Ajoute les services que tes clients utilisent : site web, messagerie, paiement… Trois à huit suffisent.</p>}
      {canManage ? <SortableList items={list} keyOf={c => c.id} nameOf={c => c.name} onMove={move} label="Services de la page">{line}</SortableList> : <ul className="divide-y divide-overlay/6">{list.map(c => <li key={c.id}>{line(c)}</li>)}</ul>}
      {canManage && (open?.id === 0 ? <Details groups={groups} busy={busy} onCancel={close} onSave={f => save(null, f)} /> : <button type="button" onClick={() => setOpen({ id: 0 })} className={SECONDARY}><Plus size={13} aria-hidden="true" />Ajouter un service</button>)}
      <p className="text-xs text-ink-3">Disponibilité sur 90 jours : une panne partielle ou majeure compte comme un arrêt ; « Dégradé » et « Maintenance » comptent comme disponible.</p>
    </div>
  );
}
