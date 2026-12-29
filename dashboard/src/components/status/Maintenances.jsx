import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Ban, CalendarClock, Check, Clock, Eye, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import api from '../../api';
import { translateText } from '../../i18n';
import { ask } from '../../utils/ask';
import { TONES, fromLocal, toLocal } from '../../utils/changeLabels';
import { searchChanges } from '../../utils/searchChanges';
import ObjectPicker, { INPUT } from '../ObjectPicker';
import { PRIMARY, SECONDARY } from '../RecordPage';
import { Pill } from '../StageTrack';
import { WindowInputs, windowText } from '../WindowField';
import MailPreview from './MailPreview';
import PagePreview from './PagePreview';
import { MAINTENANCE, failed, lang } from './words';

// Planned maintenances (v23.3): prepared, read as people will receive it, then announced. They begin and
// end by themselves; meanwhile they can be prolonged, ended or cancelled.
const LABEL = 'block text-xs text-ink-3', HEAD = 'text-xs font-semibold text-ink-2';
const REMIND = { 60: '1 heure avant', 180: '3 heures avant', 1440: '1 jour avant', 2880: '2 jours avant', 10080: '7 jours avant' };
const STARTS = [
  { id: 'maj', label: 'Mise à jour', title: 'Mise à jour prévue', message: 'Nous mettons à jour ce service. Il peut être inaccessible quelques minutes pendant ce créneau.' },
  { id: 'coupure', label: 'Coupure', title: 'Coupure prévue', message: 'Ce service sera arrêté pendant toute la durée indiquée. Pensez à terminer ce qui est en cours avant.' },
  { id: 'reseau', label: 'Intervention réseau', title: 'Intervention sur le réseau', message: 'De courtes coupures sont possibles pendant ce créneau. Aucune action n\'est attendue de votre part.' },
];
const nextHour = h => { const d = new Date(Date.now() + h * 3600e3); d.setMinutes(0, 0, 0); return toLocal(d); };

// What will be published and sent, with the buttons that do it
function Seen({ p, body, tell, children }) {
  return (
    <section aria-label="Aperçu de la maintenance" className="space-y-3 rounded-2xl border border-primary/30 p-4">
      <div><h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-1"><Eye size={14} aria-hidden="true" className="text-primary-light" />Aperçu</h3><p className="text-xs text-ink-3">Rien n'est encore parti. Chaque abonné le reçoit dans sa langue.</p></div>
      {p.near.length > 0 && <div className="text-xs text-amber-300"><p>Au même moment :</p><ul className="list-disc pl-4">{p.near.map(x => <li key={x.id}><span translate="no">{x.title}</span> <span>{windowText(x.startsAt, x.endsAt)}</span></li>)}</ul></div>}
      <div className={body ? 'grid items-start gap-3 lg:grid-cols-2' : ''}><MailPreview p={p} off={!tell} />{body && <PagePreview maintenance={body} />}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  );
}

function Form({ s, m, first, act, busy, onClose }) {
  const running = m?.status === 'running', draft = !m || m.status === 'draft';
  const [f, setF] = useState(() => (m ? { title: m.title, message: m.message, startsAt: toLocal(m.startsAt), endsAt: toLocal(m.endsAt), componentIds: m.componentIds, change: m.change && { id: m.change.id, name: m.change.title }, tell: m.tell, remindMinutes: m.remindMinutes || '' }
    : { title: '', message: '', startsAt: nextHour(24), endsAt: nextHour(26), componentIds: [], change: null, tell: true, remindMinutes: 1440, ...first }));
  const [p, setP] = useState(null), [quiet, setQuiet] = useState(false), [reading, setReading] = useState(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v })), toggle = id => set('componentIds', f.componentIds.includes(id) ? f.componentIds.filter(x => x !== id) : [...f.componentIds, id]);
  const common = { title: f.title, message: f.message, endsAt: fromLocal(f.endsAt), tell: f.tell };
  // A link that this person cannot see is left as it is
  const link = m && !m.change && !f.change ? {} : { changeId: f.change?.id || null };
  const body = running ? common : { ...common, startsAt: fromLocal(f.startsAt), componentIds: f.componentIds, remindMinutes: Number(f.remindMinutes) || null, ...link };
  const show = async e => { e.preventDefault(); setReading(true); try { setP((await api.post('/status-page/maintenances/preview', { ...body, id: m?.id, lang: lang() })).data); } catch (err) { failed(err); } finally { setReading(false); } };
  const save = async publish => {
    const b = { ...body, ...(publish ? { publish: true } : {}), ...(m ? { version: m.version, quiet } : {}) };
    if (await act(m ? api.put(`/status-page/maintenances/${m.id}`, b) : api.post('/status-page/maintenances', b), r => (r.told ? `Enregistré · ${r.told} abonné(s) prévenu(s)` : 'Enregistré'))) onClose();
  };
  const ready = f.title.trim() && f.endsAt && (running || f.startsAt);
  return (
    <>
      {p && <Seen p={p} body={{ ...body, id: m?.id }} tell={f.tell && !quiet}>
        {p.kind === 'changed' && f.tell && p.subscribers > 0 && <label className="flex w-full items-start gap-2 text-xs text-ink-2"><input type="checkbox" checked={!quiet} onChange={e => setQuiet(!e.target.checked)} className="mt-0.5 shrink-0 accent-primary" /><span>Prévenir les abonnés de ce changement</span></label>}
        <button type="button" autoFocus disabled={busy} onClick={() => save(draft)} className={PRIMARY}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} aria-hidden="true" />}{draft ? 'Annoncer la maintenance' : 'Enregistrer les changements'}</button>
        <button type="button" disabled={busy} onClick={() => setP(null)} className={SECONDARY}><Pencil size={12} aria-hidden="true" />Modifier</button>
      </Seen>}
      <form hidden={!!p} onSubmit={show} aria-label={m ? 'Modifier la maintenance' : 'Nouvelle maintenance'} className="space-y-3 rounded-2xl border border-overlay/10 p-4">
        {!m && !first && <div role="group" aria-label="Partir d'un exemple" className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-ink-3">Partir d'un exemple :</span>{STARTS.map(x => <button key={x.id} type="button" onClick={() => setF(v => ({ ...v, title: translateText(x.title), message: translateText(x.message) }))} className={SECONDARY}>{x.label}</button>)}</div>}
        <label className={LABEL}>Titre<input autoFocus value={f.title} onChange={e => set('title', e.target.value)} maxLength={120} className={`${INPUT} mt-1`} /></label>
        {running ? <label className={LABEL}>Fin du créneau<input type="datetime-local" value={f.endsAt} onChange={e => set('endsAt', e.target.value)} className={`${INPUT} mt-1`} /></label>
          : <div className="grid gap-2 sm:grid-cols-2"><WindowInputs value={f} onChange={setF} /></div>}
        <label className={LABEL}>Texte pour le public (facultatif)<textarea value={f.message} onChange={e => set('message', e.target.value)} maxLength={1500} rows={3} placeholder="Ce qui change pendant la maintenance, et ce qu'il faut prévoir" className={`${INPUT} mt-1`} /></label>
        {!running && <>
          {s.components.length > 0 && <fieldset><legend className="mb-1.5 text-xs text-ink-3">Services touchés : ils passent en « Maintenance » pendant le créneau</legend><div className="flex flex-wrap gap-1.5">
            {s.components.map(c => <button key={c.id} type="button" aria-pressed={f.componentIds.includes(c.id)} onClick={() => toggle(c.id)} className={`rounded-lg border px-2.5 py-1.5 text-xs wrap-anywhere ${f.componentIds.includes(c.id) ? 'border-primary/40 bg-primary/15 text-primary-light' : 'border-overlay/8 bg-surface text-ink-3 hover:text-ink-1'}`} translate="no">{c.name}</button>)}</div></fieldset>}
          {s.changes && <div className="space-y-1"><p className="text-xs text-ink-3">Changement lié, vu par l'équipe seulement (facultatif)</p><ObjectPicker value={f.change} onPick={x => set('change', x)} search={searchChanges(() => true)} label="Changement lié" placeholder="Titre ou numéro" /></div>}
        </>}
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <label className="flex items-start gap-2 py-1.5 text-xs text-ink-2"><input type="checkbox" checked={f.tell} onChange={e => set('tell', e.target.checked)} className="mt-0.5 shrink-0 accent-primary" /><span>Prévenir les abonnés : annonce, début, fin</span></label>
          {f.tell && !running && <label className={LABEL}>Rappel<select value={f.remindMinutes} onChange={e => set('remindMinutes', e.target.value)} className={`${INPUT} mt-1`}><option value="">Aucun rappel</option>{(s.remind || []).map(n => <option key={n} value={n}>{REMIND[n]}</option>)}</select></label>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="submit" disabled={!ready || reading} className={PRIMARY}>{reading ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} aria-hidden="true" />}Voir l'aperçu</button>
          {draft && <button type="button" disabled={!ready || busy} onClick={() => save(false)} className={SECONDARY}>Garder en brouillon</button>}
          <button type="button" onClick={onClose} className={SECONDARY}>Fermer</button>
        </div>
      </form>
    </>
  );
}

// Ended before its hour, or cancelled: the e-mail is read before it leaves
function Close({ m, cancel, act, busy, onClose }) {
  const [message, setMessage] = useState(''), [quiet, setQuiet] = useState(false), [p, setP] = useState(null), kind = cancel ? 'cancelled' : 'done';
  useEffect(() => {
    let on = true;
    const wait = setTimeout(() => api.post('/status-page/maintenances/preview', { id: m.id, kind, message, lang: lang() }).then(r => on && setP(r.data)).catch(err => on && failed(err)), 300);
    return () => { on = false; clearTimeout(wait); };
  }, [message, m.id, kind]);
  const go = async () => { if (await act(api.post(`/status-page/maintenances/${m.id}/${cancel ? 'cancel' : 'finish'}`, { version: m.version, message, quiet }), r => (r.told ? `Enregistré · ${r.told} abonné(s) prévenu(s)` : 'Enregistré'))) onClose(); };
  return (
    <section aria-label={cancel ? 'Annuler la maintenance' : 'Terminer la maintenance'} className="space-y-3 rounded-2xl border border-primary/30 p-4">
      <h3 className="text-sm font-semibold text-ink-1">{cancel ? 'Annuler la maintenance' : 'Terminer la maintenance'}</h3>
      <label className={LABEL}>Un mot pour le public (facultatif)<textarea autoFocus value={message} onChange={e => setMessage(e.target.value)} maxLength={1500} rows={2} className={`${INPUT} mt-1`} /></label>
      {p ? <>
        {p.tell && p.subscribers > 0 && <label className="flex items-start gap-2 text-xs text-ink-2"><input type="checkbox" checked={!quiet} onChange={e => setQuiet(!e.target.checked)} className="mt-0.5 shrink-0 accent-primary" /><span>Prévenir les abonnés</span></label>}
        <MailPreview p={p} off={!p.tell || quiet} />
      </> : <Loader2 size={14} className="animate-spin text-ink-4" aria-label="Chargement" />}
      <div className="flex flex-wrap gap-1.5"><button type="button" disabled={busy || !p} onClick={go} className={PRIMARY}>{cancel ? 'Confirmer l\'annulation' : 'Terminer maintenant'}</button><button type="button" onClick={onClose} className={SECONDARY}>Fermer</button></div>
    </section>
  );
}

export default function Maintenances({ s, act, busy, canManage, open, setOpen, first }) {
  const names = new Map(s.components.map(c => [c.id, c.name])), close = () => setOpen(null);
  const shown = open?.id && s.maintenances.find(m => m.id === open.id);
  if (canManage && open?.what === 'new') return <Form s={s} first={first} act={act} busy={busy} onClose={close} />;
  if (canManage && shown && open.what === 'edit') return <Form key={shown.id} s={s} m={shown} act={act} busy={busy} onClose={close} />;
  if (canManage && shown && ['cancel', 'finish'].includes(open.what)) return <Close key={open.what} m={shown} cancel={open.what === 'cancel'} act={act} busy={busy} onClose={close} />;
  const remove = async m => { if (await ask(`Supprimer « ${m.title} » ?`)) await act(api.delete(`/status-page/maintenances/${m.id}?version=${m.version}`), 'Brouillon supprimé'); };
  const button = (m, what, Icon, label) => <button type="button" onClick={() => setOpen({ id: m.id, what })} className={SECONDARY}><Icon size={12} aria-hidden="true" /><span>{label}</span>{' '}<span className="sr-only" translate="no">{m.title}</span></button>;
  const card = m => (
    <li key={m.id} className="space-y-2 rounded-xl border border-overlay/8 p-3 text-xs">
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1"><h4 className="min-w-40 flex-1 text-sm font-semibold text-ink-1 wrap-anywhere" translate="no">{m.title}</h4><Pill tone={TONES[{ draft: 'draft', planned: 'planned', running: 'in_progress', done: 'done', cancelled: 'cancelled' }[m.status]]}>{MAINTENANCE[m.status]}</Pill></div>
      <p className="flex flex-wrap items-center gap-1.5 text-ink-2"><CalendarClock size={13} aria-hidden="true" className="text-ink-3" />{windowText(m.startedAt || m.startsAt, m.endedAt || m.endsAt)}</p>
      {m.componentIds.length > 0 && <p className="text-ink-3 wrap-anywhere" translate="no">{m.componentIds.map(id => names.get(id)).filter(Boolean).join(', ')}</p>}
      {m.change && <p className="wrap-anywhere"><span className="text-ink-3">Changement lié :</span> <Link to={`/changements/${m.change.id}`} className="text-primary-light underline" translate="no">{m.change.title}</Link>{m.change.moved && ['planned', 'draft'].includes(m.status) && <span className="mt-1 flex items-start gap-1.5 text-amber-300"><AlertTriangle size={13} aria-hidden="true" className="mt-0.5 shrink-0" /><span>{`Son créneau est maintenant : ${windowText(m.change.startsAt, m.change.endsAt)}`}</span></span>}</p>}
      {m.status === 'planned' && <p className="text-ink-3">{!m.tell ? 'Les abonnés ne sont pas prévenus' : m.remindMinutes ? <><span>Rappel aux abonnés</span> : <span>{REMIND[m.remindMinutes]}</span></> : 'Abonnés prévenus, sans rappel'}</p>}
      {canManage && ['draft', 'planned', 'running'].includes(m.status) && <div className="flex flex-wrap gap-1.5">
        {button(m, 'edit', m.status === 'running' ? Clock : Pencil, m.status === 'running' ? 'Prolonger' : m.status === 'draft' ? 'Reprendre' : 'Modifier')}
        {m.status === 'running' && button(m, 'finish', Check, 'Terminer')}
        {m.status === 'draft' ? <button type="button" onClick={() => remove(m)} aria-label={`Supprimer « ${m.title} »`} className={SECONDARY}><Trash2 size={12} aria-hidden="true" />Supprimer</button> : button(m, 'cancel', Ban, 'Annuler')}
      </div>}
    </li>
  );
  const parts = [['running', 'En cours'], ['planned', 'Prévues'], ['draft', 'Brouillons'], ['past', 'Passées']].map(([k, l]) => [l, s.maintenances.filter(m => (k === 'past' ? ['done', 'cancelled'].includes(m.status) : m.status === k))]).filter(([, l]) => l.length);
  return (
    <div className="space-y-3">
      {canManage && <button type="button" onClick={() => setOpen({ what: 'new' })} className={PRIMARY}><Plus size={13} aria-hidden="true" />Planifier une maintenance</button>}
      {!parts.length && <p className="text-sm text-ink-3">Aucune maintenance. Annoncée ici, elle commence et finit seule, et tes abonnés savent à quoi s'attendre.</p>}
      {parts.map(([label, list]) => <section key={label} aria-label={label} className="space-y-2"><h3 className={HEAD}>{label}</h3><ul className="space-y-2">{list.map(card)}</ul></section>)}
    </div>
  );
}
