import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CheckCircle2, ChevronDown, Loader2, TriangleAlert } from 'lucide-react';
import api from '../../api';
import { isoDay } from './model';
import { FIELD, SMALL, WHY, fail, tz, when } from './shared';

// « À régler » (v22.3, utils/planningCare.js): what does not hold in the days to come, and who could take
// it. One line opened at a time; the line of the page keeps its height, so nothing moves while it loads.
const KIND = { open: 'À pourvoir', gone: 'Personne partie', absent: 'Personne absente', overlap: 'Deux créneaux en même temps', skill: 'Compétence manquante', uncovered: 'Heures sans personne', overload: 'Trop d\'heures' };
const RULES = [
  ['open', 'Un créneau sans personne.'], ['gone', 'La personne n\'est plus membre du planning.'], ['absent', 'Une absence couvre une partie du créneau.'],
  ['overlap', 'La même personne a deux créneaux qui se chevauchent, dans les plannings que tu vois.'], ['skill', 'Le créneau demande une compétence que la personne n\'a pas.'],
  ['uncovered', 'Une heure que le planning doit couvrir, sans aucun créneau (15 minutes au moins). Les heures à couvrir se choisissent sur la fiche du planning.'],
  ['overload', 'Du lundi au dimanche, les créneaux de la personne dans ce planning dépassent le nombre d\'heures choisi sur sa fiche. Une semaine compte les créneaux qui y commencent.'],
];
const Said = ({ i }) => {
  const { kind, slot } = i, name = <span translate="no">{slot.username || slot.userId}</span>;
  if (kind === 'open') return <span>Personne n'est prévu.</span>;
  if (kind === 'uncovered') return <span>Aucun créneau ne couvre ces heures.</span>;
  if (kind === 'gone') return <>{name} <span>n'est plus dans le planning.</span></>;
  if (kind === 'absent') return <>{name} <span>est en absence :</span> <span>{when(i.away.startsAt, i.away.endsAt)}</span></>;
  if (kind === 'overlap') return <>{name} <span>a aussi :</span> <span translate="no">{i.other.title} ({i.other.planning})</span>, <span>{when(i.other.startsAt, i.other.endsAt)}</span></>;
  if (kind === 'skill') return <>{name} <span>n'a pas la compétence</span> <span translate="no">{slot.skill}</span></>;
  return <>{name} <span>{`a ${String(i.hours).replace('.', ',')} h de créneaux cette semaine, pour ${i.max} h au plus.`}</span></>;
};

function Fix({ issue: i, onDone }) {
  const [next, setNext] = useState(false), [busy, setBusy] = useState(null), box = useRef(null);
  useEffect(() => { box.current?.focus(); }, []);
  const free = i.people.filter(p => !p.why), others = i.people.filter(p => p.why), url = `/planning/shared/${i.planningId}/slots`;
  const give = async person => {
    setBusy(person.id);
    try {
      if (i.kind === 'uncovered') await api.post(url, { title: i.slot.title, userId: person.id, startsAt: i.slot.startsAt, endsAt: i.slot.endsAt, empty: true, tz: tz() });
      else await api.patch(`${url}/${i.slot.id}`, { userId: person.id, occurrence: i.slot.occurrence, version: i.slot.version, ...(i.slot.weekly ? { scope: next ? 'next' : 'one' } : {}) });
      toast.success(`Créneau donné à ${person.name}`); await onDone(true);
    } catch (err) { fail(err); await onDone(err.response?.status === 409); }
    setBusy(null);
  };
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label="Régler" className="space-y-2 px-3 pb-3 outline-hidden">
      <p className="text-xs text-ink-3">{i.kind === 'uncovered' ? 'Créer ce créneau pour :' : i.kind === 'open' ? 'Le donner à :' : 'Le donner à quelqu\'un d\'autre :'}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {free.slice(0, 5).map(p => <button key={p.id} type="button" onClick={() => give(p)} disabled={!!busy} className={SMALL}>{busy === p.id && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}<span translate="no" className="wrap-anywhere">{p.name}</span> <span className="text-ink-3">{`${String(p.hours).replace('.', ',')} h`}</span></button>)}
        {!free.length && <span className="text-xs text-amber-400">Personne n'est disponible à ce moment.</span>}
        {(others.length > 0 || free.length > 5) && (
          <select value="" disabled={!!busy} onChange={e => give(i.people.find(p => p.id === e.target.value))} aria-label="Choisir une autre personne" className={`${FIELD} max-w-full`}>
            <option value="">Autre personne…</option>
            {free.slice(5).map(p => <option key={p.id} value={p.id} translate="no">{p.name}</option>)}
            {Object.keys(WHY).map(w => { const l = others.filter(p => p.why === w); return l.length > 0 && <optgroup key={w} label={WHY[w]}>{l.map(p => <option key={p.id} value={p.id} translate="no">{p.name}</option>)}</optgroup>; })}
          </select>
        )}
      </div>
      {free.length > 0 && <p className="text-xs text-ink-3">Les heures sont celles déjà prévues cette semaine-là dans ce planning.</p>}
      {i.slot.weekly && <label className="flex min-h-6 items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={next} onChange={e => setNext(e.target.checked)} className="accent-primary" /><span>Et toutes les semaines suivantes</span></label>}
      <Link to={`/planning?de=shared:${i.planningId}&date=${isoDay(new Date(i.slot.startsAt))}`} className="inline-block py-1 text-xs text-primary-light hover:underline">Voir cette semaine dans le planning</Link>
    </div>
  );
}

// planningId: the record of one planning; tick: read again; onFixed: the page around reads again
export default function Attention({ planningId = null, tick = 0, onFixed, start = false }) {
  const [data, setData] = useState(null), [open, setOpen] = useState(start), [at, setAt] = useState(null), [all, setAll] = useState(false), title = useRef(null), asked = useRef(0);
  const load = useCallback(() => { const n = ++asked.current; return api.get('/planning/attention', { params: { planning: planningId || undefined, tz: tz() } }).then(r => { if (n === asked.current) setData(Array.isArray(r.data?.items) ? r.data : { items: [], counts: {}, total: 0 }); }).catch(() => { if (n === asked.current) setData(d => d || false); }); }, [planningId]);
  useEffect(() => { load(); }, [load, tick]);
  const done = async changed => { if (!changed) return; await load(); setAt(null); title.current?.focus(); onFixed?.(); };
  const kinds = data ? Object.keys(KIND).filter(k => data.counts?.[k]) : [], some = !!data?.total, shown = data ? data.items.slice(0, all ? undefined : 8) : [];
  return (
    <section aria-label="À régler" className={`rounded-2xl border bg-surface-card ${some ? 'border-amber-500/30' : 'border-overlay/6'}`}>
      <h2>
        <button ref={title} type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} disabled={!data} className="flex w-full min-h-12 items-center gap-3 rounded-2xl px-4 py-2 text-left enabled:hover:bg-overlay/3">
          {data === null ? <Loader2 size={16} className="shrink-0 animate-spin text-ink-4" aria-hidden="true" /> : some ? <TriangleAlert size={16} className="shrink-0 text-amber-400" aria-hidden="true" /> : <CheckCircle2 size={16} className="shrink-0 text-emerald-400" aria-hidden="true" />}
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-ink-3">
            <span className="text-sm font-semibold text-ink-1">À régler</span>
            {data === null ? <span>Lecture des plannings…</span> : data === false ? <span>Les plannings ne répondent pas.</span> : some ? kinds.map(k => <span key={k}><span>{KIND[k]}</span> <strong className="tabular-nums text-ink-1">{data.counts[k]}</strong></span>)
              : <span>{data.plannings === 0 ? 'Aucun planning commun à surveiller.' : `Rien à régler dans les ${data.days || 14} prochains jours.`}</span>}
          </span>
          <ChevronDown size={16} className={`shrink-0 text-ink-3 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h2>
      {open && data && (
        <div className="space-y-3 px-3 pb-3">
          {some && (
            <ul className="divide-y divide-overlay/6 rounded-xl border border-overlay/6">
              {shown.map(i => (
                <li key={i.id}>
                  <button type="button" onClick={() => setAt(at === i.id ? null : i.id)} aria-expanded={at === i.id} className="flex w-full flex-wrap items-baseline gap-x-2 gap-y-0.5 px-3 py-2 text-left text-xs hover:bg-overlay/3">
                    <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-400">{KIND[i.kind]}</span>
                    <span className="font-medium text-ink-1">{when(i.slot.startsAt, i.slot.endsAt)}</span>
                    <span className="min-w-0 wrap-anywhere text-ink-2" translate="no">{i.kind === 'uncovered' ? i.planning : `${i.slot.title} · ${i.planning}`}</span>
                    <span className="basis-full min-w-0 wrap-anywhere text-ink-3"><Said i={i} /></span>
                  </button>
                  {at === i.id && <Fix issue={i} onDone={done} />}
                </li>
              ))}
            </ul>
          )}
          {data.items.length > shown.length && <button type="button" onClick={() => setAll(true)} className={SMALL}>{`Afficher ${data.items.length - shown.length} de plus`}</button>}
          {data.total > data.items.length && all && <p className="text-xs text-ink-3">{`Les ${data.items.length} premiers sont affichés, sur ${data.total}.`}</p>}
          <details className="px-1 text-xs text-ink-3"><summary className="cursor-pointer py-1">Comment c'est calculé</summary>
            <p className="py-1">{`Les ${data.days || 14} prochains jours, dans les plannings communs que tu vois.`}</p>
            <dl className="space-y-1">{RULES.map(([k, text]) => <div key={k}><dt className="inline font-medium text-ink-2">{KIND[k]}</dt> <dd className="inline">{text}</dd></div>)}</dl>
          </details>
        </div>
      )}
    </section>
  );
}
