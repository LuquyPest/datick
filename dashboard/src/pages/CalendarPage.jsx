import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarX2, ChevronLeft, ChevronRight, Copy, Loader2, Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate, fmtDay } from '../utils/format';
import { translateText } from '../i18n';
import { ask } from '../utils/ask';
import useEditor from '../hooks/useEditor';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { INPUT } from '../components/ObjectPicker';
import { calendarOf } from '../components/sla/templates';
import { CARD, Duration, FIELD, PILL, short } from '../components/sla/shared';

// Réglages → SLA et horaires → Horaires → one calendar (v19.0): its week, its closed days and the message sent
// outside the hours; beside, the month it gives and the day a time limit would end (POST /api/calendars/preview)
const LIST = '/reglages/horaires';
const DAYS = [['mon', 'Lundi'], ['tue', 'Mardi'], ['wed', 'Mercredi'], ['thu', 'Jeudi'], ['fri', 'Vendredi'], ['sat', 'Samedi'], ['sun', 'Dimanche']];
const COUNTRIES = { FR: 'France', BE: 'Belgique', CH: 'Suisse', LU: 'Luxembourg', CA: 'Canada', US: 'États-Unis', GB: 'Royaume-Uni', DE: 'Allemagne' };
const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return []; } })();
const EMPTY = { ...calendarOf('bureau').make(x => x), name: '' };
const bodyOf = c => ({ name: c.name, timezone: c.timezone, hours: c.hours, closed: c.closed.map(({ from, to, label }) => ({ from, to, label })), outsideReply: c.outsideReply, outsideText: c.outsideText });
const shift = (month, n) => { const [y, m] = month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const pad = n => String(n).padStart(2, '0');
const local = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
// A moment, on the clock of the calendar
const there = (d, timeZone) => { try { return fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone }); } catch { return fmtDate(d); } };

function Month({ data, month, onMonth }) {
  const first = (new Date(`${data.month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const cells = [...Array(first).fill(null), ...data.days], weeks = [];
  while (cells.length % 7) cells.push(null);
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const hours = d => d.ranges.map(r => r.join('–')).join(', ');
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <h4 className="flex-1 text-xs font-semibold text-ink-1" aria-live="polite">{fmtDay(`${data.month}-01`, { month: 'long', year: 'numeric' })}</h4>
        <button type="button" onClick={() => onMonth(shift(month || data.month, -1))} aria-label="Mois précédent" className="tap p-2 text-ink-3 hover:text-ink-1"><ChevronLeft size={14} /></button>
        <button type="button" onClick={() => onMonth(shift(month || data.month, 1))} aria-label="Mois suivant" className="tap p-2 text-ink-3 hover:text-ink-1"><ChevronRight size={14} /></button>
      </div>
      <table className="w-full table-fixed border-separate border-spacing-0.5 text-center text-xs">
        <thead><tr>{DAYS.map(([d, l]) => <th key={d} scope="col" className="py-1 text-[11px] font-medium text-ink-3"><span className="sr-only">{l}</span><span aria-hidden="true" translate="no">{translateText(l).slice(0, 2)}</span></th>)}</tr></thead>
        <tbody>{weeks.map((w, i) => (
          <tr key={i}>{w.map((d, j) => (d ? (
            <td key={d.date} title={d.closed !== null ? d.closed || undefined : hours(d) || undefined} className={`h-9 rounded-md tabular-nums ${d.closed !== null ? 'bg-red-500/10 text-red-400 line-through' : d.ranges.length ? 'bg-emerald-500/10 text-ink-1' : 'text-ink-3'} ${d.date === data.today ? 'ring-1 ring-primary' : ''}`}>
              <span>{Number(d.date.slice(8))}</span>
              <span className="sr-only">{' : '}{d.closed !== null ? <span>Jour fermé</span> : d.ranges.length ? <span>{hours(d)}</span> : <span>Fermé</span>}</span>
            </td>
          ) : <td key={j} />))}</tr>
        ))}</tbody>
      </table>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3"><span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-500/25" aria-hidden="true" />Ouvert</span><span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-red-500/25" aria-hidden="true" />Jour fermé</span></p>
    </div>
  );
}

// What the calendar as written gives. The server computes: the same code counts the deadlines
function Preview({ calendar, usedBy }) {
  const [month, setMonth] = useState(''), [minutes, setMinutes] = useState(480), [from, setFrom] = useState(() => local(new Date()));
  const [data, setData] = useState(null), [refused, setRefused] = useState('');
  const { hours, closed, timezone } = calendar, asked = JSON.stringify([hours, closed, timezone, month, minutes, from]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => api.post('/calendars/preview', { calendar: { hours, closed, timezone }, month: month || undefined, from, minutes }).then(r => { if (live) { setData(r.data); setRefused(''); } }).catch(err => { if (live) setRefused(err.response?.data?.error || 'Erreur'); }), 300);
    return () => { live = false; clearTimeout(t); };
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const uses = usedBy && [...(usedBy.space ? [['L\'espace', null]] : []), ...(usedBy.chat ? [['Le chat du site', null]] : []), ...usedBy.teams.map(n => ['Équipe', n]), ...usedBy.organizations.map(n => ['Organisation', n]), ...usedBy.contracts.map(n => ['Contrat', n])];
  return (
    <>
      {refused && <p role="alert" className="text-xs text-red-400">{refused}</p>}
      {!data ? !refused && <Loader2 size={16} className="animate-spin text-ink-4" /> : <>
        <section className={`${CARD} space-y-3`} aria-label="Mois">
          <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3"><span className={`${PILL} ${data.openNow ? 'bg-emerald-500/10 text-emerald-400' : 'bg-overlay/6 text-ink-3'}`}>{data.openNow ? 'Ouvert en ce moment' : 'Fermé en ce moment'}</span>
            {!data.openNow && data.nextOpening && <span><span>Réouverture :</span>{' '}<time>{there(data.nextOpening, timezone)}</time></span>}{data.weekMinutes > 0 && <span>{`${short(data.weekMinutes)} par semaine`}</span>}</p>
          <Month data={data} month={month} onMonth={setMonth} />
        </section>
        <section className={`${CARD} space-y-3`} aria-labelledby="delai">
          <h3 id="delai" className="text-sm font-semibold text-ink-1">Quand tombe un délai ?</h3>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1"><p className="text-xs text-ink-3">Un délai de</p><Duration label="Délai à essayer" hideLabel value={minutes} onChange={setMinutes} /></div>
            <label className="space-y-1"><span className="block text-xs text-ink-3">qui commence le (heure du calendrier)</span><input type="datetime-local" value={from} onChange={e => setFrom(e.target.value)} className={FIELD} /></label>
          </div>
          <div role="status" className="text-xs space-y-1">
            {data.due?.dueAt ? <>
              <p className="text-ink-2"><span>se termine le</span>{' '}<time className="font-semibold text-ink-1">{there(data.due.dueAt, timezone)}</time></p>
              {data.due.countsFrom && data.due.countsFrom !== data.due.startsAt && <p className="text-ink-3"><span>Fermé à ce moment-là : le temps commence à compter le</span>{' '}<time>{there(data.due.countsFrom, timezone)}</time></p>}
            </> : <p className="text-ink-3">{minutes ? 'Jamais : aucune heure n\'est ouverte.' : 'Écris un délai.'}</p>}
          </div>
        </section>
      </>}
      {uses && (
        <section className={`${CARD} space-y-2`} aria-labelledby="usage">
          <h3 id="usage" className="text-sm font-semibold text-ink-1">Où il sert</h3>
          {uses.length ? <ul className="text-xs text-ink-2 space-y-1">{uses.map(([kind, name], i) => <li key={i}><span>{kind}</span>{name && <>{' '}<strong translate="no" className="font-semibold text-ink-1">{name}</strong></>}</li>)}</ul>
            : <p className="text-xs text-ink-3">Nulle part pour l'instant : choisis-le pour l'espace, une équipe, une organisation ou un contrat.</p>}
        </section>
      )}
    </>
  );
}

function Week({ hours, onChange }) {
  const day = (d, list) => onChange({ ...hours, [d]: list });
  const next = list => { const end = list.at(-1)?.[1]; return !end ? ['09:00', '18:00'] : end < '14:00' ? ['14:00', '18:00'] : end < '22:00' ? [`${pad(Number(end.slice(0, 2)) + 1)}:00`, '23:00'] : ['00:00', '01:00']; };
  return (
    <section className={`${CARD} space-y-2`} aria-labelledby="semaine">
      <h2 id="semaine" className="text-sm font-semibold text-ink-1">Semaine</h2>
      <ul className="divide-y divide-overlay/6">
        {DAYS.map(([d, label]) => {
          const list = hours[d] || [];
          return (
            <li key={d} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 py-2 text-xs">
              <span className="w-full sm:w-20 shrink-0 py-1.5 font-medium text-ink-1">{label}</span>
              <span className="flex-1 min-w-52 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {!list.length && <span className="py-1.5 text-ink-3">Fermé</span>}
                {list.map((r, i) => (
                  <span key={i} className="inline-flex items-center gap-1">
                    <input type="time" value={r[0]} onChange={e => day(d, list.map((x, k) => (k === i ? [e.target.value, x[1]] : x)))} aria-label={`${label}, début de la plage ${i + 1}`} className={FIELD} />–
                    <input type="time" value={r[1] === '24:00' ? '23:59' : r[1]} onChange={e => day(d, list.map((x, k) => (k === i ? [x[0], e.target.value === '23:59' ? '24:00' : e.target.value] : x)))} aria-label={`${label}, fin de la plage ${i + 1}`} className={FIELD} />
                    <button type="button" onClick={() => day(d, list.filter((_, k) => k !== i))} aria-label={`Retirer la plage ${i + 1} du ${label.toLowerCase()}`} className="tap p-1.5 text-ink-3 hover:text-red-400"><X size={12} /></button>
                  </span>
                ))}
                {list.length < 4 && <button type="button" onClick={() => day(d, [...list, next(list)])} aria-label={`Ajouter une plage le ${label.toLowerCase()}`} className="tap p-1.5 text-ink-3 hover:text-ink-1"><Plus size={13} /></button>}
              </span>
              {d === 'mon' && <button type="button" onClick={() => onChange({ ...hours, ...Object.fromEntries(['tue', 'wed', 'thu', 'fri'].map(x => [x, list.map(r => [...r])])) })} className="inline-flex items-center gap-1.5 py-1.5 text-primary-light hover:underline"><Copy size={12} aria-hidden="true" />Copier du mardi au vendredi</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Closed({ closed, onChange }) {
  const [country, setCountry] = useState('FR'), [past, setPast] = useState(false), end = useRef(null), [added, setAdded] = useState(0);
  const today = new Date().toISOString().slice(0, 10), old = closed.filter(x => x.to < today).length;
  useEffect(() => { if (added) end.current?.querySelector(`[data-new="${added}"] input`)?.focus(); }, [added]);
  const holidays = async () => {
    const year = new Date().getFullYear();
    try {
      const lists = await Promise.all([year, year + 1].map(y => api.get('/calendars/holidays', { params: { country, year: y } }).then(r => r.data)));
      const known = new Set(closed.map(x => x.from)), more = lists.flat().filter(h => !known.has(h.from));
      onChange([...closed, ...more].sort((a, b) => (a.from < b.from ? -1 : 1)));
      toast.success(more.length ? `${more.length} jour(s) ajouté(s)` : 'Ils y sont déjà');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const set = (i, v) => onChange(closed.map((x, k) => (k === i ? { ...x, ...v } : x)));
  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="fermes">
      <div><h2 id="fermes" className="text-sm font-semibold text-ink-1">{`Jours fermés (${closed.length})`}</h2><p className="text-xs text-ink-3 mt-0.5">Le support est fermé et le temps des objectifs ne compte pas.</p></div>
      <div className="flex flex-wrap items-center gap-1.5">
        <select value={country} onChange={e => setCountry(e.target.value)} aria-label="Pays des jours fériés" className={FIELD}>{Object.entries(COUNTRIES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        <button type="button" onClick={holidays} className={SECONDARY}>Ajouter les jours fériés (cette année et la suivante)</button>
        <button type="button" onClick={() => { onChange([...closed, { from: today, to: today, label: translateText('Fermeture') }]); setAdded(closed.length + 1); }} className={SECONDARY}>Ajouter une fermeture</button>
      </div>
      {closed.length > 0 && (
        <ul ref={end} className="max-h-72 overflow-y-auto space-y-1.5" tabIndex={0} aria-label="Jours fermés">
          {closed.map((x, i) => (past || x.to >= today) && (
            <li key={i} data-new={i + 1} className="flex flex-wrap items-center gap-1.5 text-xs">
              <input type="date" value={x.from} onChange={e => set(i, { from: e.target.value, to: x.to < e.target.value ? e.target.value : x.to })} aria-label="Du" className={FIELD} />
              <input type="date" value={x.to} min={x.from} onChange={e => set(i, { to: e.target.value })} aria-label="Au" className={FIELD} />
              <input value={x.label} onChange={e => set(i, { label: e.target.value })} maxLength={60} aria-label="Nom" className={`${FIELD} flex-1 min-w-32`} />
              <button type="button" onClick={() => onChange(closed.filter((_, k) => k !== i))} aria-label={`Retirer ${x.label || x.from}`} className="tap p-1.5 text-ink-3 hover:text-red-400"><X size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      {old > 0 && <button type="button" aria-expanded={past} onClick={() => setPast(v => !v)} className="text-xs text-primary-light hover:underline py-1">{past ? 'Masquer les jours passés' : `Voir aussi ${old} jour(s) passé(s)`}</button>}
      {!closed.length && <p className="flex items-center gap-2 text-xs text-ink-3"><CalendarX2 size={14} aria-hidden="true" />Aucun jour fermé : un jour férié compterait comme un jour ouvré.</p>}
    </section>
  );
}

function Calendar({ id }) {
  const navigate = useNavigate(), [params] = useSearchParams(), template = id === 'nouveau' ? calendarOf(params.get('modele')) : null;
  const [start] = useState(() => (template ? template.make(translateText) : EMPTY));
  const [usedBy, setUsedBy] = useState(null);
  const ed = useEditor({ id, empty: start, bodyOf, missing: 'Calendrier introuvable', read: () => api.get('/calendars').then(r => { const c = (r.data.calendars || []).find(x => String(x.id) === id); setUsedBy(c?.usedBy || null); return c; }) });
  const c = ed.form;
  if (ed.failed) return <p role="alert" className="p-6 text-sm text-ink-3">{ed.failed}</p>;
  if (!c) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const { isNew, busy, dirty, set } = ed;
  const save = () => ed.act(() => (isNew ? api.post('/calendars', bodyOf(c)) : api.put(`/calendars/${id}`, bodyOf(c))), isNew ? 'Calendrier créé' : 'Calendrier enregistré', saved => { ed.open(saved); if (isNew) navigate(`${LIST}/${saved.id}`, { replace: true }); });
  const remove = async () => { if (await ask(`Supprimer le calendrier « ${ed.saved.name} » ?`)) ed.act(() => api.delete(`/calendars/${id}`), 'Calendrier supprimé', () => navigate(LIST)); };
  return (
    <EditorPage list={LIST} listLabel="Horaires" title={c.name || 'Nouveau calendrier'} dirty={dirty} scroll
      actions={<button type="button" onClick={save} disabled={busy || !c.name.trim() || (!dirty && !isNew)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le calendrier' : 'Enregistrer'}</button>}
      preview={<Preview calendar={c} usedBy={isNew ? null : usedBy} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1"><span className="block text-xs text-ink-3">Nom du calendrier</span><input value={c.name} onChange={e => set({ name: e.target.value })} maxLength={60} placeholder="Horaires du support" className={INPUT} /></label>
        <label className="space-y-1"><span className="block text-xs text-ink-3">Fuseau horaire</span><input value={c.timezone} onChange={e => set({ timezone: e.target.value })} maxLength={64} list="fuseaux" className={INPUT} /></label>
        <datalist id="fuseaux">{ZONES.map(z => <option key={z} value={z} />)}</datalist>
      </div>
      <Week hours={c.hours} onChange={hours => set({ hours })} />
      <Closed closed={c.closed} onChange={closed => set({ closed })} />
      <section className={`${CARD} space-y-2`} aria-labelledby="hors-horaires">
        <h2 id="hors-horaires" className="text-sm font-semibold text-ink-1">En dehors des horaires</h2>
        <label className="flex items-start gap-2 text-xs text-ink-1"><input type="checkbox" checked={c.outsideReply} onChange={e => set({ outsideReply: e.target.checked })} className="accent-primary mt-0.5" /><span>Prévenir le demandeur qui ouvre un ticket hors horaires (« le support est fermé, nous revenons le … »)</span></label>
        {c.outsideReply && <textarea value={c.outsideText} onChange={e => set({ outsideText: e.target.value })} rows={3} maxLength={1000} placeholder="Message personnalisé (facultatif ; sinon le message standard dans la langue du demandeur, avec la réouverture)" aria-label="Message hors horaires" className={INPUT} />}
        <Link to="/reglages/messages-envoyes/hours" className="inline-block text-xs py-1 text-primary-light hover:underline">Voir le message standard</Link>
      </section>
      {isNew ? <p className="text-xs text-ink-3">Une fois créé, choisis-le pour l'espace dans la liste, ou pour une équipe.</p> : (
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-overlay/6"><Link to={LIST} className="text-xs py-1 text-primary-light hover:underline">Choisir les horaires de l'espace</Link><button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} ml-auto hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button></div>
      )}
    </EditorPage>
  );
}

export default function CalendarPage() {
  const { calendarId } = useParams();
  return <Calendar key={calendarId} id={calendarId} />;
}
