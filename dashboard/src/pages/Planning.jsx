import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Link2, Loader2, Copy, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import SharedPlannings from '../components/SharedPlannings';
import useDialog from '../hooks/useDialog';
import { DayList, HourGrid, MonthGrid, lastOf } from '../components/planning/Views';
import { TONES, addDays, daysOf, entriesOf, fmt, isoDay, localInput, startOfDay, startOfMonth } from '../components/planning/model';

const LANG_NAMES = { fr: 'français', en: 'anglais', es: 'espagnol', de: 'allemand', it: 'italien', pt: 'portugais' };
const SLOT_INPUT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs';

// Planning (v5.4, utils/planning.js): what is planned for a person, a team or a shared planning —
// tasks (dragged to another day or hour), deadlines of their tickets, absences, slots — and an iCal
// link. v16.0: by day, week or month; the view, the date and the choice stay in the address.
const VIEWS = [['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois']];
const LEGEND = [['task', 'Tâche'], ['deadline', "Échéance d'un ticket"], ['slot', 'Créneau commun'], ['change', 'Changement'], ['absence', 'Absence']];
const NARROW = '(max-width: 767px)';
function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => { const m = window.matchMedia(NARROW), on = () => setNarrow(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  return narrow;
}

function Dialog({ title, onClose, children }) {
  const ref = useDialog(onClose);
  return (
    <div ref={ref} className="fixed inset-0 m-0 z-50 bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-surface-card border border-overlay/8 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="flex-1 text-sm font-semibold text-ink-1">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
const Field = ({ label, children }) => <label className="block space-y-1 text-xs text-ink-3"><span className="block">{label}</span>{children}</label>;

// A task without dragging it: its date and hour, or its ticket
function TaskDialog({ task, onClose, onMove }) {
  const [at, setAt] = useState(localInput(task.dueAt));
  const todo = task.state === 'todo';
  return (
    <Dialog title="Tâche planifiée" onClose={onClose}>
      <div className="text-sm space-y-1"><p className="text-ink-1 font-medium" translate="no">{task.title}</p>
        <p className="text-xs text-ink-3"><Link to={`/tickets/${task.ticketId}`} className="underline underline-offset-2 hover:text-ink-1"><span>Ticket</span> <span>#{task.ticketId}</span></Link>{task.subject && <> · <span translate="no">{task.subject}</span></>}{task.assigneeName && <> · <span translate="no">{task.assigneeName}</span></>}</p></div>
      {todo ? (
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (at) onMove(task, new Date(at)); onClose(); }}>
          <Field label="Date et heure"><input type="datetime-local" value={at} onChange={e => setAt(e.target.value)} className={`${SLOT_INPUT} w-full`} /></Field>
          <div className="flex gap-2"><button type="submit" disabled={!at} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Replanifier</button>
            <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3">Annuler</button></div>
        </form>
      ) : <p className="text-xs text-ink-3">Cette tâche est terminée.</p>}
    </Dialog>
  );
}

export default function Planning() {
  const { user } = useAuth();
  const narrow = useNarrow();
  const [query, setQuery] = useSearchParams();
  const view = VIEWS.some(v => v[0] === query.get('vue')) ? query.get('vue') : 'semaine';
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(query.get('date') || '') ? new Date(`${query.get('date')}T00:00:00`) : null;
  const date = asked && !Number.isNaN(asked.getTime()) ? asked : startOfDay(new Date());
  const scope = query.get('de') || 'me';
  const patch = changes => setQuery(prev => { const next = new URLSearchParams(prev); for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); } return next; }, { replace: true });
  const today = isoDay(new Date());
  const goTo = d => patch({ date: isoDay(d) === today ? null : isoDay(d) });
  const step = n => goTo(view === 'jour' ? addDays(date, n) : view === 'semaine' ? addDays(date, 7 * n) : startOfMonth(addDays(startOfMonth(date), n > 0 ? 32 : -1)));
  const day0 = isoDay(date);
  const [teams, setTeams] = useState([]);
  const [staff, setStaff] = useState([]);
  const [data, setData] = useState(null);
  const [ical, setIcal] = useState(null);
  const [shared, setShared] = useState([]);
  const [skills, setSkills] = useState({ skills: [], languages: [] });
  const [slot, setSlot] = useState(null); // slot being written (shared planning)
  const [task, setTask] = useState(null); // task opened
  const isFounder = user?.role === 'fondateur';
  const loadShared = useCallback(() => api.get('/planning/shared').then(r => setShared(Array.isArray(r.data?.plannings) ? r.data.plannings : [])).catch(() => {}), []);
  useEffect(() => {
    api.get(isFounder ? '/teams' : '/teams/mine').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    api.get('/tickets/staff').then(r => setStaff(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    api.get('/skills').then(r => setSkills({ skills: Array.isArray(r.data?.skills) ? r.data.skills : [], languages: Array.isArray(r.data?.languages) ? r.data.languages : [] })).catch(() => {});
    loadShared();
  }, [isFounder, loadShared]);
  const sharedId = scope.startsWith('shared:') ? Number(scope.slice(7)) : null;
  const current = shared.find(p => p.id === sharedId);
  const members = current ? staff.filter(s => current.userIds.includes(s.user_id) || teams.some(t => current.teamIds.includes(t.id) && (t.members || []).some(m => String(m.userId) === s.user_id))) : [];
  const saveSlot = async () => {
    try {
      const body = { ...slot, startsAt: new Date(slot.startsAt).toISOString(), endsAt: new Date(slot.endsAt).toISOString() };
      if (slot.id) await api.put(`/planning/shared/${sharedId}/slots/${slot.id}`, body); else await api.post(`/planning/shared/${sharedId}/slots`, body);
      toast.success('Créneau enregistré'); setSlot(null); load(true);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const deleteSlot = async () => {
    try { await api.delete(`/planning/shared/${sharedId}/slots/${slot.id}`); toast.success('Créneau supprimé'); setSlot(null); load(true); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const newSlot = day => { const a = new Date(day); a.setHours(9, 0, 0, 0); const b = new Date(day); b.setHours(18, 0, 0, 0); setSlot({ id: null, title: '', userId: '', skillId: '', startsAt: localInput(a), endsAt: localInput(b), weekly: false, until: '' }); };
  const days = useMemo(() => daysOf(view, new Date(`${day0}T00:00:00`)), [view, day0]);
  const load = useCallback(quiet => {
    const [kind, ref] = scope.includes(':') ? [scope.slice(0, scope.indexOf(':')), scope.slice(scope.indexOf(':') + 1)] : [null, null];
    const params = { from: days[0].toISOString(), to: lastOf(days).toISOString(), ...(kind ? { [kind]: ref } : {}) };
    if (quiet !== true) setData(null);
    api.get('/planning', { params }).then(r => setData(r.data)).catch(err => { setData({ tasks: [], deadlines: [], absences: [] }); toast.error(err.response?.data?.error || 'Erreur'); });
  }, [days, scope]);
  useEffect(() => { load(); }, [load]);
  const entries = useMemo(() => (data ? entriesOf(data) : []), [data]);
  // v12 (ROADMAP 3.8, WCAG 2.5.7): a task moves by drag and drop, with its « previous day / next day »
  // buttons, or by writing its date
  const moveTask = async (k, at) => {
    if (at.getTime() === new Date(k.dueAt).getTime()) return;
    try { await api.patch(`/tickets/${k.ticketId}/tasks/${k.id}`, { dueAt: at.toISOString() }); toast.success('Tâche replanifiée'); load(true); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const ctx = {
    scope, sharedId, onTask: setTask, onMove: moveTask, onNewSlot: newSlot,
    onShift: (k, n) => moveTask(k, addDays(new Date(k.dueAt), n)),
    onDay: d => patch({ vue: 'jour', date: isoDay(d) === today ? null : isoDay(d) }),
    onSlot: x => setSlot({ id: x.id, title: x.title, userId: x.userId || '', skillId: x.skillId || '', startsAt: localInput(x.startsAt), endsAt: localInput(x.endsAt), weekly: x.weekly, until: x.until ? String(x.until).slice(0, 10) : '' }),
  };
  const range = view === 'jour' ? fmt(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : view === 'mois' ? fmt(date, { month: 'long', year: 'numeric' })
      : `${fmt(days[0], { day: 'numeric', month: 'short' })} – ${fmt(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const STEP = { jour: ['Jour précédent', 'Jour suivant'], semaine: ['Semaine précédente', 'Semaine suivante'], mois: ['Mois précédent', 'Mois suivant'] }[view];
  const covered = Array.isArray(data?.coverage) ? days.map(d => data.coverage.find(c => isoDay(new Date(c.day)) === isoDay(d))) : null;
  const makeIcal = async () => { try { setIcal((await api.post('/planning/ical')).data.url); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const dropIcal = async () => { await api.delete('/planning/ical').catch(() => null); setIcal(null); toast.success('Lien iCal retiré'); };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2 mr-auto"><CalendarDays size={20} className="text-primary-light" /> Planning</h1>
        <select value={scope} onChange={e => patch({ de: e.target.value === 'me' ? null : e.target.value })} aria-label="Planning de" className={`${SLOT_INPUT} max-w-full`}>
          <option value="me">Mon planning</option>
          {staff.some(s => s.user_id !== user?.id) && <optgroup label="Personnes">{staff.filter(s => s.user_id !== user?.id).map(s => <option key={s.user_id} value={`user:${s.user_id}`} translate="no">{s.username}</option>)}</optgroup>}
          {teams.length > 0 && <optgroup label="Équipes">{teams.map(t => <option key={t.id} value={`team:${t.id}`} translate="no">{t.name}</option>)}</optgroup>}
          {shared.length > 0 && <optgroup label="Plannings communs">{shared.map(p => <option key={`s${p.id}`} value={`shared:${p.id}`} translate="no">{p.name}</option>)}</optgroup>}
          {skills.skills.length > 0 && <optgroup label="Compétences">{skills.skills.map(k => <option key={`k${k.id}`} value={`skill:${k.id}`} translate="no">{k.name}</option>)}</optgroup>}
          {skills.languages.length > 0 && <optgroup label="Langues">{skills.languages.map(l => <option key={`l${l}`} value={`lang:${l}`}>{LANG_NAMES[l] || l}</option>)}</optgroup>}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => goTo(new Date())} className="px-3 py-1.5 rounded-lg border border-overlay/8 text-xs font-medium text-ink-2 hover:text-ink-1">Aujourd'hui</button>
        <button type="button" onClick={() => step(-1)} aria-label={STEP[0]} title={STEP[0]} className="p-1.5 rounded-lg border border-overlay/8 text-ink-2 hover:text-ink-1"><ChevronLeft size={14} /></button>
        <button type="button" onClick={() => step(1)} aria-label={STEP[1]} title={STEP[1]} className="p-1.5 rounded-lg border border-overlay/8 text-ink-2 hover:text-ink-1"><ChevronRight size={14} /></button>
        <h2 className="text-sm font-semibold text-ink-1 mr-auto first-letter:uppercase" aria-live="polite">{range}</h2>
        <div className="flex gap-1 rounded-xl border border-overlay/6 bg-surface-card p-1" role="group" aria-label="Affichage">
          {VIEWS.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => patch({ vue: id === 'semaine' ? null : id })} className={`px-3 py-1 rounded-lg text-xs font-medium ${view === id ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>{label}</button>)}
        </div>
      </div>
      {!data ? <Loader2 size={16} className="animate-spin text-ink-4" />
        : view === 'mois' ? <MonthGrid days={days} month={date.getMonth()} entries={entries} tasks={data.tasks} coverage={covered} ctx={ctx} small={narrow} />
          : view === 'semaine' && narrow ? <DayList days={days} entries={entries} coverage={covered} ctx={ctx} />
            : <HourGrid days={days} entries={entries} tasks={data.tasks} coverage={covered} ctx={ctx} />}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-3">
        {LEGEND.map(([k, l]) => <span key={k} className="inline-flex items-center gap-1.5"><span className={`w-3 h-3 rounded-sm border ${TONES[k]}`} aria-hidden="true" /><span>{l}</span></span>)}
      </div>
      <p className="text-xs text-ink-3">Glisse une tâche sur un autre jour ou une autre heure pour la replanifier, ou clique dessus pour écrire sa date.</p>
      {task && <TaskDialog task={task} onClose={() => setTask(null)} onMove={moveTask} />}
      {slot && (
        <Dialog title={slot.id ? 'Modifier le créneau' : 'Nouveau créneau'} onClose={() => setSlot(null)}>
          <Field label="Intitulé du créneau"><input value={slot.title} onChange={e => setSlot(x => ({ ...x, title: e.target.value }))} placeholder="Astreinte, Accueil…" className={`${SLOT_INPUT} w-full`} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Début du créneau"><input type="datetime-local" value={slot.startsAt} onChange={e => setSlot(x => ({ ...x, startsAt: e.target.value }))} className={`${SLOT_INPUT} w-full`} /></Field>
            <Field label="Fin du créneau"><input type="datetime-local" value={slot.endsAt} onChange={e => setSlot(x => ({ ...x, endsAt: e.target.value }))} className={`${SLOT_INPUT} w-full`} /></Field>
            <Field label="Personne">
              <select value={slot.userId} onChange={e => setSlot(x => ({ ...x, userId: e.target.value }))} className={`${SLOT_INPUT} w-full`}>
                <option value="">À pourvoir</option>
                {members.map(s => <option key={s.user_id} value={s.user_id} translate="no">{s.username}</option>)}
              </select>
            </Field>
            <Field label="Compétence demandée">
              <select value={slot.skillId} onChange={e => setSlot(x => ({ ...x, skillId: e.target.value }))} className={`${SLOT_INPUT} w-full`}>
                <option value="">Aucune compétence demandée</option>
                {skills.skills.map(k => <option key={k.id} value={k.id} translate="no">{k.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={slot.weekly} onChange={e => setSlot(x => ({ ...x, weekly: e.target.checked }))} className="accent-primary" />Chaque semaine</label>
            {slot.weekly && <label className="inline-flex items-center gap-1.5 text-xs text-ink-3"><span>Répéter jusqu'au</span><input type="date" value={slot.until} onChange={e => setSlot(x => ({ ...x, until: e.target.value }))} className={SLOT_INPUT} /></label>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={saveSlot} disabled={!slot.title.trim() || !slot.startsAt || !slot.endsAt} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer le créneau</button>
            <button type="button" onClick={() => setSlot(null)} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3">Annuler</button>
            {slot.id && <button type="button" onClick={deleteSlot} className="ml-auto px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-red-400">Supprimer le créneau</button>}
          </div>
        </Dialog>
      )}
      {isFounder && <SharedPlannings plannings={shared} staff={staff} teams={teams} onChange={loadShared} />}
      <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2">
        <h2 className="text-sm font-semibold text-ink-2 flex items-center gap-2"><Link2 size={14} aria-hidden="true" /> Dans mon agenda (iCal)</h2>
        <p className="text-xs text-ink-3">Un lien secret à ajouter à Google Agenda, Outlook ou Calendrier : mes tâches planifiées, les échéances de mes tickets et mes absences. En créer un nouveau coupe l'ancien.</p>
        {ical && (
          <div className="flex items-center gap-2"><code className="text-[11px] break-all text-ink-2 bg-overlay/6 rounded px-1.5 py-1 flex-1">{ical}</code>
            <button type="button" onClick={() => navigator.clipboard?.writeText(ical).then(() => toast.success('Copié'))} aria-label="Copier le lien iCal" className="p-1.5 text-ink-3 hover:text-ink-1"><Copy size={12} /></button></div>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={makeIcal} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white">{ical ? 'Nouveau lien' : 'Créer mon lien iCal'}</button>
          <button type="button" onClick={dropIcal} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3 hover:text-ink-1">Retirer mon lien</button>
        </div>
      </section>
    </div>
  );
}
