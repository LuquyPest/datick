import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Minus, Package, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';

// Consumables of the inventory (v14.8, utils/consumables.js): the stock, what goes in and out, the threshold
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const BTN = 'px-2.5 py-1.5 rounded-lg text-[11px] border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50 inline-flex items-center gap-1.5';
const fail = err => toast.error(err.response?.data?.error || 'Erreur');

function ItemForm({ item, onSave, onCancel, onDelete }) {
  const [f, setF] = useState({ name: item?.name || '', reference: item?.reference || '', location: item?.location || '', alertAt: item?.alertAt ?? '', notes: item?.notes || '', stock: '' });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const { stock, ...rest } = f;
  return (
    <div className="space-y-2">
      <label className="block text-[11px] text-ink-3">Nom du consommable<input value={f.name} onChange={e => set('name', e.target.value)} maxLength={120} placeholder="Toner noir" className={`${INPUT} mt-0.5`} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-ink-3">Référence<input value={f.reference} onChange={e => set('reference', e.target.value)} maxLength={100} placeholder="TN-2420" className={`${INPUT} mt-0.5`} /></label>
        <label className="text-[11px] text-ink-3">Rangé où<input value={f.location} onChange={e => set('location', e.target.value)} maxLength={200} className={`${INPUT} mt-0.5`} /></label>
        {!item && <label className="text-[11px] text-ink-3">Stock de départ<input type="number" min="0" value={f.stock} onChange={e => set('stock', e.target.value)} className={`${INPUT} mt-0.5`} /></label>}
        <label className="text-[11px] text-ink-3">Alerter à partir de<input type="number" min="0" value={f.alertAt} onChange={e => set('alertAt', e.target.value)} placeholder="vide : jamais" className={`${INPUT} mt-0.5`} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!f.name.trim()} onClick={() => onSave(item ? rest : f)} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer le consommable</button>
        <button type="button" onClick={onCancel} className={BTN}>Annuler</button>
        {onDelete && <button type="button" onClick={onDelete} className={BTN}><Trash2 size={12} /> Supprimer</button>}
      </div>
    </div>
  );
}

// One item, open: a move, its last moves, its settings
function Item({ id, canWrite, onChanged, onGone }) {
  const [c, setC] = useState(null);
  const [m, setM] = useState({ qty: 1, reason: '', ticketId: '' });
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/consumables/${id}`).then(r => setC(r.data)).catch(onGone); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return <Loader2 size={14} className="animate-spin text-ink-4" />;
  const move = async sign => {
    setBusy(true);
    try { setC((await api.post(`/consumables/${id}/moves`, { delta: sign * Number(m.qty), reason: m.reason, ticketId: m.ticketId || null })).data); setM({ qty: 1, reason: '', ticketId: '' }); onChanged(); } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const save = async b => { try { setC((await api.put(`/consumables/${id}`, b)).data); setEdit(false); onChanged(); toast.success('Consommable enregistré'); } catch (err) { fail(err); } };
  const del = async () => { if (!await ask(`Supprimer « ${c.name} » et ses mouvements ?`)) return; try { await api.delete(`/consumables/${id}`); onGone(); onChanged(); } catch (err) { fail(err); } };
  if (edit) return <ItemForm item={c} onSave={save} onCancel={() => setEdit(false)} onDelete={del} />;
  const ok = Number.isInteger(Number(m.qty)) && Number(m.qty) > 0;
  return (
    <div className="space-y-2">
      {canWrite && <>
        <div className="grid grid-cols-[5rem_1fr] gap-2">
          <label className="text-[11px] text-ink-3">Quantité<input type="number" min="1" value={m.qty} onChange={e => setM(x => ({ ...x, qty: e.target.value }))} className={`${INPUT} mt-0.5`} /></label>
          <label className="text-[11px] text-ink-3">Pour quoi<input value={m.reason} onChange={e => setM(x => ({ ...x, reason: e.target.value }))} maxLength={200} placeholder="Imprimante de l'accueil" className={`${INPUT} mt-0.5`} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input value={m.ticketId} onChange={e => setM(x => ({ ...x, ticketId: e.target.value.replace(/\D/g, '') }))} inputMode="numeric" placeholder="N° de ticket" aria-label="Ticket du mouvement" className={`${INPUT} w-28!`} />
          <button type="button" disabled={busy || !ok || c.stock < Number(m.qty)} onClick={() => move(-1)} className={BTN}><Minus size={12} /> Sortir</button>
          <button type="button" disabled={busy || !ok} onClick={() => move(1)} className={BTN}><Plus size={12} /> Ajouter au stock</button>
          <button type="button" onClick={() => setEdit(true)} className={BTN}>Modifier</button>
        </div>
      </>}
      {c.moves.length > 0 && (
        <ul className="space-y-1 max-h-48 overflow-y-auto" tabIndex={0} aria-label="Mouvements du stock">
          {c.moves.map(x => (
            <li key={x.id} className="flex flex-wrap items-baseline gap-x-1.5 text-[11px] text-ink-3">
              <span className={`font-semibold tabular-nums w-8 ${x.delta < 0 ? 'text-amber-400' : 'text-emerald-400'}`}>{x.delta > 0 ? `+${x.delta}` : x.delta}</span>
              <span>{`reste ${x.stock}`}</span>{x.reason && <span className="text-ink-2" translate="no">{x.reason}</span>}
              {x.ticketId && <Link to={`/tickets/${x.ticketId}`} className="text-primary-light hover:underline">{`#${x.ticketId}`}</Link>}
              <span translate="no">{`${x.by} · ${fmtDate(x.at)}`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// first: the one to open at once (Parc → À traiter)
export function Consumables({ canWrite, first = null }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(first); // an id, or 'new'
  const load = () => api.get('/consumables').then(r => setList(r.data.consumables || [])).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const create = async b => { try { const { data } = await api.post('/consumables', b); setOpen(data.id); load(); toast.success('Consommable enregistré'); } catch (err) { fail(err); } };
  return (
    <section className="space-y-2" aria-label="Consommables">
      <h2 className="text-[11px] font-semibold text-ink-3 flex items-center gap-1.5"><Package size={13} aria-hidden="true" /> Consommables</h2>
      {!list && <Loader2 size={14} className="animate-spin text-ink-4" />}
      {list?.length === 0 && open !== 'new' && <p className="text-xs text-ink-4">Toner, câbles, souris : suis le stock et sois prévenu quand il devient bas.</p>}
      <ul className="space-y-1.5">
        {(list || []).map(c => (
          <li key={c.id} className="rounded-xl border border-overlay/8 px-3 py-2 space-y-2">
            <button type="button" onClick={() => setOpen(o => (o === c.id ? null : c.id))} aria-expanded={open === c.id} className="w-full flex items-center gap-2 text-left text-xs min-h-6">
              <span className="min-w-0 flex-1"><span className="text-ink-1" translate="no">{c.name}</span>{c.reference && <span className="text-ink-3" translate="no">{` · ${c.reference}`}</span>}{c.location && <span className="block text-[11px] text-ink-3" translate="no">{c.location}</span>}</span>
              {c.low && <span className="text-[11px] text-amber-400 font-semibold">Stock bas</span>}
              <span className="text-sm font-semibold text-ink-1 tabular-nums">{c.stock}</span>
            </button>
            {open === c.id && <Item key={c.id} id={c.id} canWrite={canWrite} onChanged={load} onGone={() => setOpen(null)} />}
          </li>
        ))}
      </ul>
      {canWrite && (open === 'new' ? <div className="rounded-xl border border-overlay/8 p-3"><ItemForm onSave={create} onCancel={() => setOpen(null)} /></div>
        : <button type="button" onClick={() => setOpen('new')} className={BTN}><Plus size={12} /> Nouveau consommable</button>)}
    </section>
  );
}
