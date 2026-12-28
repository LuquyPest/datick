import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, TriangleAlert } from 'lucide-react';
import api from '../../api';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { Dialog, FIELD, Field } from '../../components/planning/shared';
import { hours } from '../../components/contracts/ContractForm';
import { day } from './shared';

// The contract that follows, seen before it is created (v23.4): the server says what it would be, what it would
// already hold, and which contracts of the organisation it would meet
export default function RenewDialog({ contract, onClose, onDone, onChanged }) {
  const [f, setF] = useState(null), [plan, setPlan] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), turn = useRef(0);
  const amount = n => (contract.kind === 'hours' ? hours(n) : `${n} ticket(s)`);
  const body = f && { name: f.name, startsOn: f.startsOn, endsOn: f.endsOn, autoRenew: f.autoRenew, ...(contract.kind === 'unlimited' ? {} : { quota: contract.kind === 'hours' ? Math.round(Number(f.quota) * 60) : Number(f.quota) }) };
  const text = JSON.stringify(body);
  useEffect(() => {
    const n = ++turn.current;
    const t = setTimeout(() => api.post(`/contracts/${contract.id}/renewal`, JSON.parse(text) || {}).then(({ data }) => {
      if (n !== turn.current) return;
      setPlan(data); setError('');
      setF(x => x || { name: data.next.name, startsOn: data.next.startsOn, endsOn: data.next.endsOn, autoRenew: data.next.autoRenew, quota: contract.kind === 'hours' ? data.next.quota / 60 : data.next.quota ?? '' });
    }).catch(err => { if (n === turn.current) { setPlan(null); setError(err.response?.data?.error || 'Erreur'); } }), f ? 300 : 0);
    return () => clearTimeout(t);
  }, [text, contract.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // What is confirmed is what was just shown
  const shown = plan && f && plan.next.startsOn === f.startsOn && plan.next.endsOn === (f.endsOn || null) && plan.next.quota === (body.quota ?? null);
  const set = o => setF(x => ({ ...x, ...o }));
  const go = async () => {
    setBusy(true);
    try { const { data } = await api.post(`/contracts/${contract.id}/renew`, { ...body, version: contract.version }); toast.success('Contrat renouvelé'); onDone(data.id); } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur');
      if (err.response?.status === 409) { onChanged(); onClose(); } else setBusy(false);
    }
  };
  return (
    <Dialog title="Renouveler ce contrat" wide onClose={onClose}>
      {!f && !error && <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />}
      {f && <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom du contrat"><input value={f.name} maxLength={100} onChange={e => set({ name: e.target.value })} className={`${FIELD} w-full`} /></Field>
        {contract.kind !== 'unlimited' && <Field label={contract.kind === 'hours' ? 'Heures du forfait' : 'Nombre de tickets du contrat'}><input type="number" min={contract.kind === 'hours' ? 0.5 : 1} step={contract.kind === 'hours' ? 0.5 : 1} value={f.quota} onChange={e => set({ quota: e.target.value })} className={`${FIELD} w-full`} /></Field>}
        <Field label="Début"><input type="date" value={f.startsOn} onChange={e => set({ startsOn: e.target.value })} className={`${FIELD} w-full`} /></Field>
        <Field label="Fin"><input type="date" value={f.endsOn} onChange={e => set({ endsOn: e.target.value })} className={`${FIELD} w-full`} /></Field>
        <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={f.autoRenew} onChange={e => set({ autoRenew: e.target.checked })} className="accent-primary" />Renouvelé à la fin</label>
      </div>}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      {plan && <section aria-label="Ce qui sera créé" className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs text-ink-2">
        <h3 className="font-semibold text-ink-1">Ce qui sera créé</h3>
        <p><span translate="no" className="wrap-anywhere text-ink-1">{plan.next.name}</span> · <span>{plan.next.quota === null ? 'Illimité' : amount(plan.next.quota)}</span> · <span>{plan.next.endsOn ? `du ${day(plan.next.startsOn)} au ${day(plan.next.endsOn)}` : `à partir du ${day(plan.next.startsOn)}, sans fin`}</span></p>
        <p>L'objectif SLA, ses horaires, les alertes et les notes sont repris. Le contrat actuel ne change pas.</p>
        {plan.already > 0 && <p>{`Déjà consommé à ces dates : ${amount(plan.already)}.`}</p>}
        {plan.gap > 0 && <p className="flex items-start gap-1.5 text-amber-400"><TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{`${plan.gap} jour(s) sans contrat entre les deux.`}</span></p>}
        {plan.overlaps.length > 0 && <div className="flex items-start gap-1.5 text-amber-400"><TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden="true" /><div><p>Il recouvre d'autres contrats : un même ticket compterait deux fois.</p><ul>{plan.overlaps.map(o => <li key={o.id}><span translate="no" className="wrap-anywhere">{o.name}</span> · <span>{o.endsOn ? `du ${day(o.startsOn)} au ${day(o.endsOn)}` : `à partir du ${day(o.startsOn)}, sans fin`}</span></li>)}</ul></div></div>}
      </section>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={go} disabled={busy || !shown || !f.name.trim()} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Créer le contrat suivant</button>
        <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>Annuler</button>
      </div>
    </Dialog>
  );
}
