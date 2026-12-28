import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CalendarRange } from 'lucide-react';
import api from '../../api';
import { translateText, uiLocale } from '../../i18n';
import { ask } from '../../utils/ask';
import { PRIMARY } from '../RecordPage';
import WeekApply from './WeekApply';
import WeekEditor from './WeekEditor';
import WeekTable from './WeekTable';
import { READY } from './ready';
import { addDays, isoDay, lastOf7, startOfWeek } from './model';
import { CARD, FIELD, SMALL, fail } from './shared';

// The typical weeks of a planning (v22.3): one is opened at a time, to read, change or apply
const hhmm = d => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export default function WeeksTab({ data, skills, reload }) {
  const { planning, people, weeks } = data;
  const [params, setParams] = useSearchParams(), [draft, setDraft] = useState(null), [monday, setMonday] = useState(() => isoDay(startOfWeek(new Date()))), [busy, setBusy] = useState(false);
  const open = Number(params.get('semaine')) || (weeks.length === 1 ? weeks[0].id : null), act = params.get('geste');
  const go = (id, geste) => setParams(p => { const n = new URLSearchParams(p); if (id) n.set('semaine', id); else n.delete('semaine'); if (geste) n.set('geste', geste); else n.delete('geste'); return n; }, { replace: true });
  const names = Object.fromEntries(people.map(p => [p.id, p.name]));
  const done = async id => { setDraft(null); go(id); await reload(); };
  const start = slots => setDraft({ name: translateText('Semaine type'), slots });
  // What is on the planning that week, person included
  const fromWeek = async () => {
    setBusy(true);
    try {
      const a = startOfWeek(new Date(`${monday}T00:00:00`)), b = lastOf7(a);
      const { slots } = (await api.get('/planning', { params: { shared: planning.id, from: a.toISOString(), to: b.toISOString() } })).data;
      const own = (slots || []).filter(s => new Date(s.startsAt) >= a && new Date(s.endsAt) - new Date(s.startsAt) <= 864e5).map(s => ({ day: (new Date(s.startsAt).getDay() + 6) % 7, start: hhmm(s.startsAt), end: hhmm(s.endsAt), title: s.title, userId: s.userId && names[s.userId] ? String(s.userId) : null, skillId: s.skillId || null }));
      if (own.length) start(own); else toast.error('Aucun créneau cette semaine-là');
    } catch (err) { fail(err); }
    setBusy(false);
  };
  const remove = async w => {
    if (!await ask(`Supprimer la semaine type « ${w.name} » ? Les créneaux déjà posés restent.`)) return;
    try { await api.delete(`/planning/shared/${planning.id}/weeks/${w.id}`); toast.success('Semaine type supprimée'); go(null); await reload(); } catch (err) { fail(err); }
  };
  if (draft) return <WeekEditor planning={planning} people={people} skills={skills} week={draft} onDone={done} onCancel={() => setDraft(null)} />;
  return (
    <div className="space-y-4">
      {weeks.map(w => {
        const on = open === w.id;
        if (on && act === 'modifier') return <WeekEditor key={w.id} planning={planning} people={people} skills={skills} week={w} onDone={done} onCancel={() => go(w.id)} />;
        return (
          <React.Fragment key={w.id}>
            <section className={`${CARD} space-y-3`}>
              <h3><button type="button" onClick={() => go(on ? null : w.id)} aria-expanded={on} className="flex w-full flex-wrap items-baseline gap-x-2 text-left text-sm font-semibold text-ink-1"><span translate="no" className="min-w-0 wrap-anywhere">{w.name}</span> <span className="text-xs font-normal text-ink-3">{`${w.slots.length} créneau(x) par semaine`}</span></button></h3>
              {on && <>
                <WeekTable slots={w.slots} names={names} />
                <div className="flex flex-wrap gap-2">
                  {act !== 'appliquer' && <button type="button" onClick={() => go(w.id, 'appliquer')} className={PRIMARY}><CalendarRange size={13} aria-hidden="true" />Appliquer sur une période</button>}
                  <button type="button" onClick={() => go(w.id, 'modifier')} className={SMALL}>Modifier la semaine</button>
                  <button type="button" onClick={() => remove(w)} className={`${SMALL} text-red-400`}>Supprimer la semaine</button>
                </div>
              </>}
            </section>
            {on && act === 'appliquer' && <WeekApply planning={planning} week={w} onDone={() => { setParams({}, { replace: true }); reload(true); }} onCancel={() => go(w.id)} />}
          </React.Fragment>
        );
      })}
      <section className={`${CARD} space-y-3`}>
        <h3 className="text-sm font-semibold text-ink-1">{weeks.length ? 'Une autre semaine type' : 'Écrire une semaine type'}</h3>
        {!weeks.length && <p className="text-xs text-ink-3">Une semaine écrite une fois, puis posée sur la période de ton choix. Tu vois chaque créneau avant de l'écrire.</p>}
        <div className="flex flex-wrap gap-2">
          {READY.filter(r => r.slots.length).map(r => <button key={r.id} type="button" onClick={() => start(r.slots.map(s => ({ ...s, title: translateText(s.title) })))} className={SMALL}>{r.title}</button>)}
          <button type="button" onClick={() => start([])} className={SMALL}>Partir de zéro</button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-xs text-ink-3"><span className="block">Reprendre la semaine du</span><input type="date" value={monday} onChange={e => setMonday(e.target.value)} className={FIELD} /></label>
          <button type="button" onClick={fromWeek} disabled={busy || !monday} className={SMALL}>{monday ? `Copier du ${addDays(startOfWeek(new Date(`${monday}T00:00:00`)), 0).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' })} au ${addDays(startOfWeek(new Date(`${monday}T00:00:00`)), 6).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' })}` : 'Copier cette semaine'}</button>
        </div>
      </section>
    </div>
  );
}
