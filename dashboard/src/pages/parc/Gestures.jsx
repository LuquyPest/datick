import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import ObjectPicker, { INPUT, searchPeople, searchTickets } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { RETIRE_REASONS, inDays } from '../../utils/assets';

// What is done every day with an element of the inventory, one small form each: hand it over, send it to
// repair, take it back repaired, take it out of the inventory (v19.4: utils/assetLife.js). Used on its
// page and in « À traiter ».
//   act   (promise, words when done) => the answer, or false when it was refused (already said)
const LABEL = 'block text-[11px] text-ink-3';
const Field = ({ label, ...input }) => <label className={LABEL}>{label}<input {...input} className={`${INPUT} mt-0.5`} /></label>;
function Frame({ title, onSubmit, children, ok, disabled, onDone, danger }) {
  const [busy, setBusy] = useState(false);
  const submit = async e => { e.preventDefault(); setBusy(true); if (await onSubmit() === false) setBusy(false); };
  return (
    <form onSubmit={submit} aria-label={title} className="rounded-2xl border border-primary/30 bg-primary/5 p-4 space-y-3 max-w-2xl">
      <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
      {children}
      <div className="flex flex-wrap gap-1.5"><button type="submit" disabled={busy || disabled} className={danger ? PRIMARY.replace('bg-primary', 'bg-red-600') : PRIMARY}>{ok}</button><button type="button" onClick={onDone} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}

// Handing it over: who, and until when if it is a loan
export function HandOver({ a, act, onDone }) {
  const [who, setWho] = useState(null);
  const [loan, setLoan] = useState(!!a.loanable);
  const [dueOn, setDueOn] = useState(inDays(7));
  const [note, setNote] = useState('');
  const go = async () => await act(api.post(`/assets/${a.id}/hand-over`, { contactId: who.contactId, staffId: who.staffId, ...(loan ? { dueOn, note } : {}) }), 'Matériel remis') && onDone();
  return (
    <Frame title="Remettre à quelqu'un" onSubmit={go} ok="Remettre maintenant" disabled={!who || (loan && !dueOn)} onDone={onDone}>
      <ObjectPicker autoFocus value={who} onPick={setWho} search={searchPeople(loan)} label="À qui le remettre" placeholder="Nom ou adresse e-mail" />
      {a.loanable && (
        <div role="radiogroup" aria-label="Pour combien de temps" className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-2">
          <label className="flex min-h-7 items-center gap-1.5"><input type="radio" name="remise" checked={loan} onChange={() => setLoan(true)} className="accent-primary" />Un prêt, à rendre</label>
          <label className="flex min-h-7 items-center gap-1.5"><input type="radio" name="remise" checked={!loan} onChange={() => { setLoan(false); if (who?.staffId) setWho(null); }} className="accent-primary" />Pour de bon</label>
        </div>
      )}
      {loan ? (
        <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
          <Field label="À rendre le" type="date" required value={dueOn} min={inDays(0)} onChange={e => setDueOn(e.target.value)} />
          <Field label="Note" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Accessoires, état au départ…" />
        </div>
      ) : <p className="text-xs text-ink-3">Cette personne devient le propriétaire de l'élément, qui passe en service.</p>}
    </Frame>
  );
}

const REPAIR = { reason: '', provider: '', reference: '', expectedOn: '' };
function RepairFields({ f, set, autoFocus = true }) {
  return (
    <>
      <Field label="Ce qui est en panne" autoFocus={autoFocus} required value={f.reason} onChange={e => set('reason', e.target.value)} maxLength={300} placeholder="Écran cassé, ne démarre plus…" />
      <Field label="Qui répare (facultatif)" value={f.provider} onChange={e => set('provider', e.target.value)} maxLength={120} placeholder="Atelier, service après-vente…" />
      <Field label="Retour prévu le (facultatif)" type="date" min={inDays(0)} value={f.expectedOn} onChange={e => set('expectedOn', e.target.value)} />
    </>
  );
}
export function RepairStart({ a, act, onDone }) {
  const [f, setF] = useState(REPAIR), [ticket, setTicket] = useState(null);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const open = (a.linked?.tickets || []).filter(t => t.status === 'open');
  const go = async () => await act(api.post(`/assets/${a.id}/repair`, { ...f, ticketId: ticket?.id || null }), 'Mis en réparation') && onDone();
  return (
    <Frame title={a.status === 'maintenance' ? 'Décrire la réparation' : 'Mettre en réparation'} onSubmit={go} ok="Mettre en réparation" disabled={!f.reason.trim()} onDone={onDone}>
      <div className="grid gap-2 sm:grid-cols-2">
        <RepairFields f={f} set={set} />
        <Field label="N° de dossier (facultatif)" value={f.reference} onChange={e => set('reference', e.target.value)} maxLength={100} />
      </div>
      <div className={LABEL}><span className="block mb-0.5">Ticket de la panne (facultatif)</span>
        <ObjectPicker value={ticket} onPick={setTicket} search={searchTickets} label="Ticket de la panne" placeholder="Numéro, sujet ou personne" />
        {!ticket && open.length > 0 && <span className="mt-1 flex flex-wrap gap-1.5">{open.slice(0, 3).map(t => <button key={t.id} type="button" translate="no" onClick={() => setTicket({ id: t.id, name: `#${t.id} ${t.subject || ''}` })} className="tap max-w-full truncate rounded-md border border-overlay/8 px-2 py-1 text-ink-2 hover:text-ink-1">{`#${t.id} ${t.subject || ''}`}</button>)}</span>}
      </div>
      {a.ownerContactName && <p className="text-xs text-ink-3">La personne qui l'a le garde : il lui revient une fois réparé.</p>}
    </Frame>
  );
}
export function RepairEnd({ a, act, onDone }) {
  const [f, setF] = useState({ outcome: 'fixed', cost: '', note: '', retire: false });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const go = async () => await act(api.post(`/assets/${a.id}/repaired`, { ...f, cost: f.cost === '' ? null : Number(f.cost), retire: f.outcome === 'unfixed' && f.retire }), 'Retour enregistré') && onDone();
  return (
    <Frame title="Retour de réparation" onSubmit={go} ok="Enregistrer le retour" onDone={onDone}>
      <div role="radiogroup" aria-label="Résultat de la réparation" className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-2">
        <label className="flex min-h-7 items-center gap-1.5"><input type="radio" name="retour" checked={f.outcome === 'fixed'} onChange={() => set('outcome', 'fixed')} className="accent-primary" />Réparé</label>
        <label className="flex min-h-7 items-center gap-1.5"><input type="radio" name="retour" checked={f.outcome === 'unfixed'} onChange={() => set('outcome', 'unfixed')} className="accent-primary" />Non réparé</label>
      </div>
      <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
        <Field label="Coût de la réparation" type="number" min="0" step="0.01" value={f.cost} onChange={e => set('cost', e.target.value)} />
        <Field label="Ce qui a été fait" value={f.note} onChange={e => set('note', e.target.value)} maxLength={500} />
      </div>
      {f.outcome === 'fixed' ? <p className="text-xs text-ink-3">{a.ownerContactId ? 'Il repasse en service, chez la personne qui l\'a.' : 'Il repasse en stock.'}</p>
        : <label className="flex min-h-7 items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={f.retire} onChange={e => set('retire', e.target.checked)} className="accent-primary" />Irréparable : le sortir du parc</label>}
    </Frame>
  );
}

const ReasonSelect = ({ value, onChange }) => (
  <label className={LABEL}>Pourquoi
    <select required value={value} onChange={e => onChange(e.target.value)} className={`${INPUT} mt-0.5`}><option value="">Choisir…</option>{Object.entries(RETIRE_REASONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
  </label>
);
// What it will do is said before: bookings, licences, what rests on it
export function Retire({ a, act, onDone }) {
  const [f, setF] = useState({ reason: '', on: inDays(0), note: '' }), [plan, setPlan] = useState(null);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  useEffect(() => { let live = true; api.get(`/assets/${a.id}/retire`).then(r => { if (live) setPlan(r.data); }).catch(() => {}); return () => { live = false; }; }, [a.id]);
  const go = async () => await act(api.post(`/assets/${a.id}/retire`, f), 'Sorti du parc') && onDone();
  const names = list => list.map((x, i) => <React.Fragment key={x.id}>{i > 0 && ', '}<Link to={`/parc/${x.id}`} translate="no" className="text-primary-light underline">{x.name}</Link></React.Fragment>);
  return (
    <Frame title="Sortir du parc" onSubmit={go} ok="Sortir du parc" danger disabled={!f.reason || !f.on || !!plan?.loan} onDone={onDone}>
      <div className="grid gap-2 sm:grid-cols-2">
        <ReasonSelect value={f.reason} onChange={v => set('reason', v)} />
        <Field label="Sorti le" type="date" required max={inDays(0)} value={f.on} onChange={e => set('on', e.target.value)} />
      </div>
      <Field label="Note (facultative)" value={f.note} onChange={e => set('note', e.target.value)} maxLength={300} placeholder="Acheteur, bon de reprise…" />
      <ul className="list-disc pl-4 space-y-1 text-xs text-ink-2">
        {plan?.loan && <li className="text-red-400">Il est prêté : enregistre d'abord son retour.</li>}
        <li>Sa fiche et son historique restent, avec le statut « Retiré ».</li>
        {a.ownerContactName && <li><span>Il n'est plus à</span> <span translate="no">{a.ownerContactName}</span></li>}
        {plan?.booked > 0 && <li>{`${plan.booked} réservation(s) annulée(s)`}</li>}
        {plan?.licences.length > 0 && <li><span>Licences libérées :</span> {names(plan.licences)}</li>}
        {plan?.dependents.length > 0 && <li className="text-amber-400"><span>Encore reliés à lui :</span> {names(plan.dependents)}</li>}
      </ul>
    </Frame>
  );
}

// The same for several elements at once, in the small panel of the list (components/DataList.jsx)
export function BulkRepair({ go }) {
  const [f, setF] = useState(REPAIR);
  return <form className="space-y-1.5" onSubmit={e => { e.preventDefault(); go(f); }}><RepairFields f={f} set={(k, v) => setF(x => ({ ...x, [k]: v }))} /><button type="submit" disabled={!f.reason.trim()} className={PRIMARY}>Mettre en réparation</button></form>;
}
export function BulkRetire({ go }) {
  const [reason, setReason] = useState(''), [note, setNote] = useState('');
  return (
    <form className="space-y-1.5" onSubmit={e => { e.preventDefault(); go({ reason, note }); }}>
      <ReasonSelect value={reason} onChange={setReason} /><Field label="Note (facultative)" value={note} onChange={e => setNote(e.target.value)} maxLength={300} />
      <p className="text-[11px] text-ink-3">Les fiches restent. Les propriétaires sont retirés et les licences libérées ; un élément prêté est refusé.</p>
      <button type="submit" disabled={!reason} className={PRIMARY}>Sortir du parc</button>
    </form>
  );
}
export function BulkDate({ go }) {
  const [day, setDay] = useState('');
  return <form className="space-y-1.5" onSubmit={e => { e.preventDefault(); go(day); }}><Field label="Nouvelle fin de garantie" type="date" required value={day} onChange={e => setDay(e.target.value)} /><button type="submit" disabled={!day} className={PRIMARY}>Changer la garantie</button></form>;
}
