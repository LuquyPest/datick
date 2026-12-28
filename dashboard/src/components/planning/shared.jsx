import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';
import api from '../../api';
import useDialog from '../../hooks/useDialog';
import { browserTimeZone } from '../../utils/format';
import { fmt, sameDay, time } from './model';

// Shared by the parts of the planning (v22.3)
export const FIELD = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
export const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
export const PILL = 'inline-block rounded-full px-2 py-0.5 text-[11px] font-medium';
export const SMALL = 'inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-overlay/8 px-2.5 py-1 text-xs text-ink-2 hover:text-ink-1 hover:border-overlay/20 disabled:opacity-50';
export const tz = browserTimeZone;
export const fail = err => toast.error(err.response?.data?.error || 'Erreur');

// Why somebody cannot take a slot (utils/planningCare.js)
export const WHY = { absent: 'en absence', busy: 'a déjà un créneau', skill: 'n\'a pas la compétence', overload: 'dépasserait ses heures', gone: 'n\'est plus dans le planning' };

// « lun. 5 janv. 18:00 – 22:00 », with the second day when it ends on another one
export const day = d => fmt(new Date(d), { weekday: 'short', day: 'numeric', month: 'short' });
export const when = (a, b) => `${day(a)} ${time(a)} – ${sameDay(new Date(a), new Date(b)) || new Date(b) - new Date(a) < 864e5 ? '' : `${day(b)} `}${time(b)}`;

export function Dialog({ title, onClose, wide = false, children }) {
  const ref = useDialog(onClose);
  return (
    <div ref={ref} className="fixed inset-0 m-0 z-50 bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[90vh] overflow-y-auto bg-surface-card border border-overlay/8 rounded-2xl p-5 space-y-4`}>
        <div className="flex items-center gap-3">
          <h2 className="flex-1 min-w-0 wrap-anywhere text-sm font-semibold text-ink-1">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
export const Field = ({ label, hint, children }) => <label className="block min-w-0 space-y-1 text-xs text-ink-3"><span className="block">{label}</span>{children}{hint && <span className="block">{hint}</span>}</label>;

// The people to choose from: those who can first, the others with the reason
export function PersonOptions({ people, value, currentName }) {
  const free = people.filter(p => !p.why), others = people.filter(p => p.why), known = !value || people.some(p => p.id === String(value));
  return (
    <>
      <option value="">À pourvoir</option>
      {!known && <option value={value} translate="no">{currentName || value}</option>}
      {free.length > 0 && <optgroup label="Disponibles">{free.map(p => <option key={p.id} value={p.id} translate="no">{p.name}</option>)}</optgroup>}
      {others.length > 0 && <optgroup label="Pas disponibles">{others.map(p => <option key={p.id} value={p.id} translate="no">{p.name}</option>)}</optgroup>}
    </>
  );
}
// Who is free at a time: read again when it changes, a late answer never replaces the last one asked
export function usePeople(planningId, { startsAt, endsAt, skillId, slotKey = '' }) {
  const [people, setPeople] = useState([]);
  useEffect(() => {
    const a = new Date(startsAt), b = new Date(endsAt);
    if (!planningId || Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b <= a) return undefined;
    let live = true;
    const t = setTimeout(() => api.get(`/planning/shared/${planningId}/people`, { params: { startsAt: a.toISOString(), endsAt: b.toISOString(), skillId: skillId || undefined, key: slotKey, tz: tz() } })
      .then(r => { if (live) setPeople(Array.isArray(r.data?.people) ? r.data.people : []); }).catch(() => {}), 200);
    return () => { live = false; clearTimeout(t); };
  }, [planningId, startsAt, endsAt, skillId, slotKey]);
  return people;
}
