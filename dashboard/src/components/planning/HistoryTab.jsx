import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { ask } from '../../utils/ask';
import { SMALL, fail, when } from './shared';

// What changed in a shared planning, by whom (v22.3, planning_events)
const KIND = { slot_add: 'Créneau posé', slot_edit: 'Créneau changé', slot_skip: 'Créneau sauté une fois', slot_delete: 'Créneau supprimé', slot_restore: 'Créneau rétabli', week_save: 'Semaine type enregistrée', week_delete: 'Semaine type supprimée',
  week_apply: 'Semaine type appliquée', week_undo: 'Semaine type retirée', planning_create: 'Planning créé', planning_edit: 'Réglages du planning changés' };
const SCOPE = { one: 'cette fois seulement', next: 'à partir de cette fois', all: 'toute la répétition' };
const person = n => (n ? <span translate="no">{n}</span> : <span>à pourvoir</span>);
function Detail({ kind, d }) {
  if (kind === 'week_apply') return <><span translate="no">{d.name}</span> · <span>{`${d.n} créneau(x)`}</span></>;
  if (kind === 'week_undo') return <><span translate="no">{d.name}</span> · <span>{`${d.n} créneau(x) retiré(s)`}</span></>;
  if (!d.at) return d.name ? <><span translate="no">{d.name}</span>{d.was && <> (<span>avant :</span> <span translate="no">{d.was}</span>)</>}</> : null;
  const w = d.was;
  return (
    <>
      <span translate="no">{d.title}</span> · <span>{when(d.at, d.end)}</span> · {person(d.who)}
      {w && w.who !== d.who && <> (<span>avant :</span> {person(w.who)})</>}
      {w && (w.at !== d.at || w.end !== d.end) && <> (<span>avant :</span> <span>{when(w.at, w.end)}</span>)</>}
      {w && w.title !== d.title && <> (<span>avant :</span> <span translate="no">{w.title}</span>)</>}
      {d.scope && <> · <span>{SCOPE[d.scope]}</span></>}{!d.scope && d.weekly && <> · <span>chaque semaine</span></>}
    </>
  );
}
export default function HistoryTab({ planning, onChange }) {
  const [list, setList] = useState(null), [more, setMore] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(async before => {
    try { const { data } = await api.get(`/planning/shared/${planning.id}/history`, { params: { before } }); setList(l => (before ? [...(l || []), ...data.items] : data.items || [])); setMore(!!data.more); } catch { setList(l => l || false); }
  }, [planning.id]);
  useEffect(() => { load(); }, [load]);
  const undo = async i => {
    if (!await ask(`Supprimer les ${i.left} créneaux posés par « ${i.detail.name} » ? Ceux qui ont été changés depuis restent.`)) return;
    setBusy(true);
    try { const { count } = (await api.post(`/planning/shared/${planning.id}/batches/${i.detail.batch}/undo`)).data; toast.success(`${count} créneau(x) retiré(s)`); await load(); onChange(); } catch (err) { fail(err); }
    setBusy(false);
  };
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (!list) return <p className="text-sm text-ink-3">Indisponible.</p>;
  if (!list.length) return <p className="text-sm text-ink-3">L'historique commence à la version 22.3 : rien n'a changé depuis.</p>;
  return (
    <div className="space-y-3">
      <ol className="divide-y divide-overlay/5 rounded-2xl border border-overlay/6 bg-surface-card">
        {list.map(i => (
          <li key={i.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-4 py-2.5 text-xs">
            <span className="font-medium text-ink-1">{KIND[i.kind] || i.kind}</span>
            <span className="min-w-0 wrap-anywhere text-ink-2"><Detail kind={i.kind} d={i.detail} /></span>
            <span className="ml-auto text-ink-3">{i.by && <><span translate="no">{i.by}</span> · </>}<time>{fmtDate(i.at)}</time></span>
            {i.left > 0 && <button type="button" onClick={() => undo(i)} disabled={busy} className={SMALL}>{`Retirer les ${i.left} créneaux`}</button>}
          </li>
        ))}
      </ol>
      {more && <button type="button" onClick={() => load(list.at(-1).id)} className={SMALL}>Afficher la suite</button>}
    </div>
  );
}
