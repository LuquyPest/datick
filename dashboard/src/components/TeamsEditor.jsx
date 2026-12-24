import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Loader2, Plus, UsersRound } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { STAGE_CLS, STAGE_COLOR_NAMES } from '../hooks/useStages';
import Folds from './Fold';
import { short } from './sla/shared';
import { ask } from '../utils/ask';

const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const MODES = [['none', 'Aucune (file seulement)'], ['round_robin', 'Tour à tour'], ['load', 'Selon la charge']];
const EMPTY = { name: '', color: 'violet', level: null, assignMode: 'none', maxOpen: 0, subjects: [], tagIds: [], members: [], calendarId: null, olaMinutes: null, escalations: [] };

function Chips({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.length === 0 && <span className="text-[11px] text-ink-4">—</span>}
      {options.map(([v, name]) => {
        const on = value.includes(v);
        return (
          <button key={v} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter(x => x !== v) : [...value, v])}
            className={`px-2 py-0.5 rounded-md border text-[11px] ${on ? 'bg-primary/15 border-primary/40 text-ink-1' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{name}</button>
        );
      })}
    </div>
  );
}

function TeamForm({ initial, draft, onDraft, staff, subjects, tags, calendars = [], teams = [], onSave, onDelete, busy }) {
  // What is being written is kept when another team is opened
  const [t, setT] = useState(draft || initial);
  const set = (k, v) => { const next = { ...t, [k]: v }; setT(next); onDraft(next); };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block space-y-1"><span className="block text-[11px] font-semibold text-ink-3">Nom de l'équipe</span>
          <input value={t.name} onChange={e => set('name', e.target.value)} maxLength={60} placeholder="Facturation" aria-label="Nom de l'équipe" className={INPUT} />
        </label>
        <label className="block space-y-1"><span className="block text-[11px] font-semibold text-ink-3">Couleur de l'équipe</span>
          <select value={t.color} onChange={e => set('color', e.target.value)} aria-label="Couleur de l'équipe" className={`${INPUT} ${(STAGE_CLS[t.color] || STAGE_CLS.slate).text}`}>
            {Object.entries(STAGE_COLOR_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </label>
        <label className="block space-y-1"><span className="block text-[11px] font-semibold text-ink-3">Attribution automatique</span>
          <select value={t.assignMode} onChange={e => set('assignMode', e.target.value)} aria-label="Attribution automatique" className={INPUT}>
            {MODES.map(([k, n]) => <option key={k} value={k}>Attribution : {n}</option>)}
          </select>
        </label>
        <label className="block space-y-1"><span className="block text-[11px] font-semibold text-ink-3">Plafond de tickets ouverts par personne</span>
          <input type="number" min={0} max={500} value={t.maxOpen} onChange={e => set('maxOpen', Math.max(0, Math.min(500, parseInt(e.target.value) || 0)))}
            aria-label="Plafond de tickets ouverts par personne" title="Tickets ouverts au plus par personne avant de passer au suivant (0 = sans plafond)" className={INPUT} />
        </label>
        <label className="block space-y-1"><span className="block text-[11px] font-semibold text-ink-3">Niveau de support</span>
          <select value={t.level || ''} onChange={e => set('level', e.target.value ? Number(e.target.value) : null)} aria-label="Niveau de support" title="« Escalader » sur un ticket le confie à l'équipe du niveau suivant" className={INPUT}>
            <option value="">Niveau : aucun</option>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => <option key={n} value={n}>{`Niveau ${n}`}</option>)}
          </select>
        </label>
      </div>
      {calendars.length > 0 && (
        <label className="block text-[11px] font-semibold text-ink-3">Horaires de l'équipe
          <select value={t.calendarId || ''} onChange={e => set('calendarId', e.target.value ? Number(e.target.value) : null)} className={`${INPUT} mt-1 font-normal`}>
            <option value="">Ceux de l'espace</option>
            {calendars.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-ink-3">Membres</p>
        <Chips label="Membres" options={staff.map(s => [s.user_id, s.username])} value={t.members} onChange={v => set('members', v)} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-ink-3">Reçoit les tickets des sujets</p>
          <Chips label="Sujets" options={subjects.map(s => [s, s])} value={t.subjects} onChange={v => set('subjects', v)} />
        </div>
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-ink-3">… ou portant les tags</p>
          <Chips label="Tags" options={tags.map(g => [g.id, g.name])} value={t.tagIds} onChange={v => set('tagIds', v)} />
        </div>
      </div>
      {/* v19.0: written on its own page, with its escalation and its try-out */}
      <div className="space-y-1">
        <p className="text-[11px] font-semibold text-ink-3">Délai interne (OLA)</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
          <span>{t.olaMinutes ? short(t.olaMinutes) : 'Aucun'}</span>
          {t.escalations?.length > 0 && <span className="text-ink-3">{`${t.escalations.length} niveau(x) d'escalade`}</span>}
          {initial.id ? <Link to={`/reglages/objectifs-sla/equipe-${initial.id}`} className="py-0.5 text-primary-light hover:underline">Régler le délai interne<span className="sr-only" translate="no">{` ${initial.name}`}</span></Link> : <span className="text-ink-3">Il se règle une fois l'équipe créée.</span>}
        </p>
      </div>
      <div className="flex gap-2">
        <button onClick={() => onSave(t)} disabled={busy || !t.name.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">
          {busy && <Loader2 size={12} className="animate-spin" />}{initial.id ? 'Enregistrer' : 'Créer l\'équipe'}
        </button>
        {onDelete && (
          <button onClick={onDelete} disabled={busy} aria-label={`Supprimer l'équipe ${initial.name}`} className="px-2.5 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3 hover:text-red-400 inline-flex items-center gap-1">
            <Trash2 size={12} aria-hidden="true" />Supprimer
          </button>
        )}
      </div>
    </div>
  );
}

// A team closed: who is in it, how tickets reach a person, where they come from (v20.2)
function InBrief({ t, draft }) {
  const from = t.subjects.length + t.tagIds.length;
  return (
    <>{t.members.length ? <span translate="no">{t.members.map(m => m.username).join(', ')}</span> : <span className="text-amber-400">Personne dans cette équipe</span>} · <span>{MODES.find(([k]) => k === t.assignMode)?.[1]}</span> · <span>{from ? `${from} sujet(s) ou tag(s)` : 'Aucun sujet ni tag : reçoit seulement ce qu\'on lui confie'}</span>{draft && <> · <span className="text-amber-400">Modifications non enregistrées</span></>}</>
  );
}

// Équipe → Équipes (v4.2): teams of staff, the subjects and tags they receive, their automatic
// assignment (in turn, by load) and a cap of open tickets per person
export default function TeamsEditor() {
  const [teams, setTeams] = useState(null);
  const [ctx, setCtx] = useState({ staff: [], subjects: [], tags: [] });
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(0);
  const [drafts, setDrafts] = useState({}), [open, setOpen] = useState(undefined);
  useEffect(() => {
    api.get('/teams').then(r => setTeams(r.data)).catch(() => setTeams(false));
    Promise.all([api.get('/tickets/staff'), api.get('/teams/options'), api.get('/calendars').catch(() => ({ data: {} }))])
      .then(([s, o, c]) => setCtx({ staff: s.data || [], subjects: o.data?.subjects || [], tags: o.data?.tags || [], calendars: c.data?.calendars || [] }))
      .catch(() => {});
  }, []);
  if (teams === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (teams === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  // id: whose draft is now saved, or gone
  const run = async (id, fn, ok) => {
    setBusy(true);
    try { setTeams((await fn()).data); toast.success(ok); setKey(k => k + 1); setDrafts(d => ({ ...d, [id]: undefined })); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const body = t => ({ name: t.name, color: t.color, level: t.level || null, assignMode: t.assignMode, maxOpen: t.maxOpen, subjects: t.subjects, tagIds: t.tagIds, members: t.members, calendarId: t.calendarId || null, olaMinutes: t.olaMinutes || null, escalations: t.olaMinutes ? (t.escalations || []) : [] });
  return (
    <div className="space-y-4 max-w-4xl">
      <p className="text-sm text-ink-3 inline-flex items-start gap-2"><UsersRound size={16} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
        Une équipe reçoit les nouveaux tickets de ses sujets ou de ses tags, et les voit dans sa file (Ma file → Mes équipes). Avec l'attribution automatique, chaque nouveau ticket va à un membre disponible, tour à tour ou à celui qui en a le moins ; les absents, les personnes en vacances, celles qui ne peuvent pas voir le ticket ou au plafond sont passés. Les tickets confidentiels ne sont jamais attribués.
      </p>
      <Folds open={open === undefined ? (teams[0]?.id ?? 'new') : open} onOpen={setOpen} items={[
        ...teams.map(t => ({ id: t.id, icon: UsersRound, name: t.name, title: <span translate="no">{t.name}</span>, summary: <InBrief t={t} draft={!!drafts[t.id]} />, content: (
          <TeamForm key={`${t.id}-${key}`} busy={busy} {...ctx} teams={teams} draft={drafts[t.id]} onDraft={v => setDrafts(d => ({ ...d, [t.id]: v }))}
            initial={{ id: t.id, name: t.name, color: t.color, level: t.level || null, assignMode: t.assignMode, maxOpen: t.maxOpen, subjects: t.subjects, tagIds: t.tagIds, members: t.members.map(m => m.userId), calendarId: t.calendarId || null, olaMinutes: t.olaMinutes || null, escalations: t.escalations || [] }}
            onSave={v => run(t.id, () => api.put(`/teams/${t.id}`, body(v)), 'Équipe enregistrée')}
            onDelete={async () => await ask(`Supprimer l'équipe « ${t.name} » ? Ses tickets restent, sans équipe.`) && run(t.id, () => api.delete(`/teams/${t.id}`), 'Équipe supprimée')} />) })),
        { id: 'new', icon: Plus, title: 'Nouvelle équipe', summary: drafts.new ? 'Modifications non enregistrées' : null, content: <TeamForm key={`new-${key}`} draft={drafts.new} onDraft={v => setDrafts(d => ({ ...d, new: v }))} busy={busy} {...ctx} teams={teams} initial={EMPTY} onSave={v => run('new', () => api.post('/teams', body(v)), 'Équipe créée')} /> },
      ]} />
    </div>
  );
}
