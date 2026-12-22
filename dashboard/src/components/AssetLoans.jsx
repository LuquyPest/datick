import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HandHelping, Loader2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDay } from '../utils/format';

// Equipment loans (v14.2, utils/assetLoans.js): those of one element, and the list of the space
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const BTN = 'px-2.5 py-1 rounded-lg text-[11px] border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50';
export const LOAN_STATE = { booked: 'Réservé', out: 'Prêté', late: 'En retard', returned: 'Rendu', cancelled: 'Annulé' };
const STATE_CLS = { booked: 'text-sky-300 bg-sky-500/10', out: 'text-primary-light bg-primary/10', late: 'text-red-300 bg-red-500/10', returned: 'text-ink-3 bg-overlay/5', cancelled: 'text-ink-3 bg-overlay/5' };
const day = d => fmtDay(d, { day: 'numeric', month: 'short', year: 'numeric' });
const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fail = err => toast.error(err.response?.data?.error || 'Erreur');

function State({ state }) { return <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${STATE_CLS[state]}`}>{LOAN_STATE[state]}</span>; }

// The person who borrows: a contact or a member of the staff, found by name or address
function Borrower({ value, onChange }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    let alive = true;
    const t = setTimeout(() => api.get('/assets/loans/people', { params: { q } }).then(r => { if (alive) setFound(r.data.people || []); }).catch(() => {}), 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);
  if (value) return (
    <p className="flex items-center gap-1.5 text-xs text-ink-1">
      <span className="text-ink-3">Pour :</span><span translate="no">{value.name}</span>
      <button type="button" onClick={() => onChange(null)} aria-label="Changer de personne" className="tap text-ink-4 hover:text-ink-1"><X size={11} /></button>
    </p>
  );
  return (
    <div className="space-y-1">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Nom ou adresse de la personne" aria-label="Personne qui emprunte" className={INPUT} />
      {found.length > 0 && (
        <ul className="rounded-lg border border-overlay/8 divide-y divide-overlay/6 max-h-40 overflow-y-auto">
          {found.map(p => (
            <li key={p.contactId || p.staffId}><button type="button" onClick={() => { onChange(p); setQ(''); }} className="w-full text-left px-2.5 py-1.5 text-xs text-ink-1 hover:bg-overlay/5">
              <span translate="no">{p.name}</span>{p.detail && <span className="text-ink-3">{p.detail === 'staff' ? <> · <span>équipe</span></> : <span translate="no">{` · ${p.detail}`}</span>}</span>}
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AssetLoans({ assetId, onChanged }) {
  const [loans, setLoans] = useState(null);
  const [form, setForm] = useState(null); // { who, startsOn, dueOn, note }
  const [back, setBack] = useState(null); // { id, note, maintenance }
  const [due, setDue] = useState(null); // { id, on }
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/assets/${assetId}/loans`).then(r => setLoans(r.data.loans || [])).catch(() => setLoans([])); }, [assetId]);
  const act = async (call, ok) => {
    setBusy(true);
    try { setLoans((await call).data.loans); setForm(null); setBack(null); setDue(null); toast.success(ok); onChanged?.(); } catch (err) { fail(err); }
    finally { setBusy(false); }
  };
  const lend = handOver => act(api.post(`/assets/${assetId}/loans`, { contactId: form.who.contactId, staffId: form.who.staffId, startsOn: form.startsOn, dueOn: form.dueOn, note: form.note, handOver }), handOver ? 'Matériel remis' : 'Prêt réservé');
  const running = (loans || []).filter(l => ['booked', 'out', 'late'].includes(l.state)), past = (loans || []).filter(l => !running.includes(l));
  return (
    <section className="space-y-2" aria-label="Prêts de l'élément">
      <div className="flex items-center gap-2">
        <h2 className="text-[11px] font-semibold text-ink-3 flex items-center gap-1.5"><HandHelping size={13} aria-hidden="true" /> Prêts</h2>
        {!form && <button type="button" onClick={() => setForm({ who: null, startsOn: plus(0), dueOn: plus(7), note: '' })} className={`${BTN} ml-auto`}>Prêter ou réserver</button>}
      </div>
      {form && (
        <div className="rounded-xl border border-overlay/8 p-3 space-y-2">
          <Borrower value={form.who} onChange={who => setForm(f => ({ ...f, who }))} />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[11px] text-ink-3">Du<input type="date" value={form.startsOn} onChange={e => setForm(f => ({ ...f, startsOn: e.target.value }))} className={`${INPUT} mt-0.5`} /></label>
            <label className="text-[11px] text-ink-3">À rendre le<input type="date" value={form.dueOn} min={form.startsOn} onChange={e => setForm(f => ({ ...f, dueOn: e.target.value }))} className={`${INPUT} mt-0.5`} /></label>
          </div>
          <input value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} maxLength={500} placeholder="Note : accessoires, état au départ…" aria-label="Note du prêt" className={INPUT} />
          <div className="flex flex-wrap gap-2">
            {form.startsOn <= plus(0) && <button type="button" disabled={busy || !form.who || !form.dueOn} onClick={() => lend(true)} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Remettre maintenant</button>}
            <button type="button" disabled={busy || !form.who || !form.startsOn || !form.dueOn} onClick={() => lend(false)} className={BTN}>Réserver</button>
            <button type="button" onClick={() => setForm(null)} className={BTN}>Annuler</button>
          </div>
        </div>
      )}
      {loans && !running.length && !form && <p className="text-xs text-ink-4">Disponible : aucun prêt en cours.</p>}
      <ul className="space-y-1.5">
        {running.map(l => (
          <li key={l.id} className="rounded-xl border border-overlay/8 px-3 py-2 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <State state={l.state} /><span className="text-ink-1" translate="no">{l.borrower || '—'}</span>
              <span className="text-ink-3">{`Du ${day(l.startsOn)} au ${day(l.dueOn)}`}</span>
              {l.ticketId && <Link to={`/tickets/${l.ticketId}`} className="text-primary-light hover:underline">{`#${l.ticketId}`}</Link>}
            </div>
            {l.note && <p className="text-[11px] text-ink-3" translate="no">{l.note}</p>}
            {back?.id === l.id ? (
              <div className="space-y-1.5">
                <input value={back.note} onChange={e => setBack(b => ({ ...b, note: e.target.value }))} maxLength={500} placeholder="État au retour (facultatif)" aria-label="État au retour" className={INPUT} />
                <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={back.maintenance} onChange={e => setBack(b => ({ ...b, maintenance: e.target.checked }))} className="accent-primary" />À réparer : le mettre en maintenance</label>
                <div className="flex gap-1.5"><button type="button" disabled={busy} onClick={() => act(api.post(`/assets/loans/${l.id}/return`, { note: back.note, maintenance: back.maintenance }), 'Retour enregistré')} className={BTN}>Enregistrer le retour</button><button type="button" onClick={() => setBack(null)} className={BTN}>Annuler</button></div>
              </div>
            ) : due?.id === l.id ? (
              <div className="flex flex-wrap gap-1.5">
                <input type="date" value={due.on} min={plus(0)} onChange={e => setDue(d => ({ ...d, on: e.target.value }))} aria-label="Nouvelle date de retour" className={`${INPUT} w-40!`} />
                <button type="button" disabled={busy || !due.on} onClick={() => act(api.post(`/assets/loans/${l.id}/extend`, { dueOn: due.on }), 'Date de retour changée')} className={BTN}>Enregistrer la date</button>
                <button type="button" onClick={() => setDue(null)} className={BTN}>Annuler</button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {l.state === 'booked'
                  ? <><button type="button" disabled={busy} onClick={() => act(api.post(`/assets/loans/${l.id}/out`), 'Matériel remis')} className={BTN}>Remettre</button><button type="button" disabled={busy} onClick={() => act(api.post(`/assets/loans/${l.id}/cancel`), 'Réservation annulée')} className={BTN}>Annuler la réservation</button></>
                  : <button type="button" onClick={() => setBack({ id: l.id, note: '', maintenance: false })} className={BTN}>Rendu</button>}
                <button type="button" onClick={() => setDue({ id: l.id, on: l.dueOn })} className={BTN}>Changer la date de retour</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {past.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-ink-3 hover:text-ink-1">{`Prêts passés (${past.length})`}</summary>
          <ul className="mt-1.5 space-y-1">
            {past.map(l => <li key={l.id} className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3"><State state={l.state} /><span translate="no">{l.borrower || '—'}</span><span>{`Du ${day(l.startsOn)} au ${day(l.dueOn)}`}</span>{l.returnNote && <span translate="no">{l.returnNote}</span>}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

// Every loan of the space, and what is free on given days
export function LoansOverview({ refresh }) {
  const [view, setView] = useState('active');
  const [loans, setLoans] = useState(null);
  const [range, setRange] = useState({ from: plus(0), to: plus(7) });
  const [free, setFree] = useState(null);
  useEffect(() => { let alive = true; setLoans(null); api.get('/assets/loans', { params: { view } }).then(r => { if (alive) setLoans(r.data.loans || []); }).catch(() => { if (alive) setLoans([]); }); return () => { alive = false; }; }, [view, refresh]);
  useEffect(() => {
    if (!range.from || !range.to) return;
    let alive = true;
    api.get('/assets/loans/available', { params: range }).then(r => { if (alive) setFree(r.data.assets || []); }).catch(() => {});
    return () => { alive = false; };
  }, [range, refresh]);
  return (
    <section className="rounded-xl border border-overlay/8 p-3 space-y-3" aria-label="Prêts de matériel">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Prêts à afficher">
        {[['active', 'En cours'], ['late', 'En retard'], ['past', 'Passés']].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${view === k ? 'bg-primary/10 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>{l}</button>
        ))}
      </div>
      {!loans ? <Loader2 size={14} className="animate-spin text-ink-4" /> : loans.length === 0 ? <p className="text-xs text-ink-4">Aucun prêt.</p> : (
        <ul className="space-y-1">
          {loans.map(l => (
            <li key={l.id}><Link to={`/parc/${l.assetId}`} className="block rounded-lg px-2 py-1.5 hover:bg-overlay/5">
              <span className="flex items-center gap-2 text-xs"><State state={l.state} /><span className="text-ink-1 truncate" translate="no">{`${l.typeIcon ? `${l.typeIcon} ` : ''}${l.assetName}`}</span></span>
              <span className="block text-[11px] text-ink-3 mt-0.5"><span translate="no">{l.borrower || '—'}</span> · <span>{`Du ${day(l.startsOn)} au ${day(l.dueOn)}`}</span></span>
            </Link></li>
          ))}
        </ul>
      )}
      <div className="space-y-1.5 border-t border-overlay/6 pt-2.5">
        <p className="text-[11px] font-semibold text-ink-3">Libre sur une période</p>
        <div className="grid grid-cols-2 gap-1.5">
          <input type="date" value={range.from} onChange={e => setRange(r => ({ ...r, from: e.target.value }))} aria-label="Libre du" className={INPUT} />
          <input type="date" value={range.to} min={range.from} onChange={e => setRange(r => ({ ...r, to: e.target.value }))} aria-label="Libre au" className={INPUT} />
        </div>
        {free && (free.length === 0 ? <p className="text-xs text-ink-4">Aucun élément ne se prête : coche « Se prête » sur sa fiche.</p> : (
          <ul className="space-y-0.5 max-h-48 overflow-y-auto">
            {free.map(a => <li key={a.id} className="flex items-center gap-2 text-xs"><Link to={`/parc/${a.id}`} className={`block truncate py-1 leading-4 hover:underline ${a.free ? 'text-ink-1' : 'text-ink-3'}`} translate="no">{`${a.typeIcon ? `${a.typeIcon} ` : ''}${a.name}`}</Link><span className={`ml-auto shrink-0 text-[11px] ${a.free ? 'text-emerald-300' : 'text-ink-3'}`}>{a.free ? 'Libre' : 'Pris'}</span></li>)}
          </ul>
        ))}
      </div>
    </section>
  );
}
