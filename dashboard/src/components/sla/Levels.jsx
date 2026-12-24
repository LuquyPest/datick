import React from 'react';
import { Flag, Plus, Trash2 } from 'lucide-react';
import { SECONDARY } from '../RecordPage';
import { FIELD, OBJECTIVE, TODO, short } from './shared';

// v19.0: the escalation of an objective, or of the internal limit of a team, read along its delay
// (utils/slaEscalation.js): one line per level, opened alone beside. A level is found by its place in
// the list (« niveau:0 »), and shown by delay, then percentage.
export const MAX_LEVELS = 6;
export const acts = l => !!(l.notify || l.raisePriority || l.alertChannel || l.teamId || l.followerIds?.length);
const twice = (list, l) => list.some(x => x !== l && x.objective === l.objective && x.percent === l.percent);
// What the server would refuse
export const levelOk = (list, l) => acts(l) && l.percent >= 10 && l.percent <= 500 && !twice(list, l);
export const levelAt = (list, key) => { const m = /^niveau:(\d)$/.exec(key || ''); return m && list[Number(m[1])] ? Number(m[1]) : -1; };
export function newLevel(list, objectives, minutes) {
  const objective = objectives.filter(o => minutes[o]).at(-1) || objectives[0];
  const percent = [100, 75, 50, 150, 200, 25, 300].find(n => !list.some(l => l.objective === objective && l.percent === n)) || 120;
  return { objective, percent, notify: true, raisePriority: false, alertChannel: false, teamId: null, followerIds: [] };
}

function Does({ l, ctx }) {
  const out = [l.notify && ['Prévenir'], l.raisePriority && ['Monter la priorité'], l.alertChannel && ['Salon d\'escalade'], l.teamId && ['Passer à l\'équipe', ctx.teams.find(t => t.id === l.teamId)?.name || `#${l.teamId}`],
    l.followerIds?.length > 0 && ['Observateurs', l.followerIds.map(id => ctx.staff.find(s => s.user_id === id)?.username || id).join(', ')]].filter(Boolean);
  if (!out.length) return <span>Choisis au moins une action</span>;
  return out.map(([text, own], i) => <React.Fragment key={text}>{i > 0 && ' · '}<span>{text}</span>{own && <>{' '}<span translate="no">{own}</span></>}</React.Fragment>);
}

export function LevelList({ value, objectives, minutes, ctx, open, onOpen, onAdd }) {
  return (
    <section className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3" aria-labelledby="escalade">
      <div><h2 id="escalade" className="text-sm font-semibold text-ink-1">Escalade</h2><p className="text-xs text-ink-3 mt-0.5">Ce qui se passe quand le délai avance. Chaque niveau ne joue qu'une fois par ticket.</p></div>
      {objectives.map(o => {
        const mine = value.map((l, i) => ({ l, i })).filter(x => x.l.objective === o).sort((a, b) => a.l.percent - b.l.percent);
        if (!mine.length) return null;
        const line = ({ l, i }) => (
          <li key={i}><button type="button" aria-pressed={open === `niveau:${i}`} onClick={() => onOpen(`niveau:${i}`)}
            className={`w-full text-left flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-xl border px-3 py-2.5 text-xs ${open === `niveau:${i}` ? 'border-primary/60 ring-1 ring-primary/40' : 'border-overlay/8 hover:border-overlay/20'}`}>
            <span className="w-14 shrink-0 text-sm font-semibold text-ink-1 tabular-nums">{`${l.percent} %`}</span>
            <span className="flex-1 min-w-40 text-ink-2 wrap-anywhere"><Does l={l} ctx={ctx} /></span>
            {!levelOk(value, l) ? TODO : minutes[o] && <span className="text-ink-3 tabular-nums">{`après ${short(Math.round(minutes[o] * l.percent / 100)) || '1 min'}`}</span>}
          </button></li>
        );
        return (
          <div key={o} className="space-y-1.5">
            {objectives.length > 1 && <h3 className="text-xs font-semibold text-ink-2">{OBJECTIVE[o]}</h3>}
            <ol className="space-y-1.5" aria-label={OBJECTIVE[o]}>
              {mine.filter(x => x.l.percent < 100).map(line)}
              <li className="flex items-center gap-2 px-3 text-[11px] text-ink-3"><Flag size={12} aria-hidden="true" /><span>{minutes[o] ? `Échéance : ${short(minutes[o])}` : 'Ce délai n\'est pas réglé'}</span><span className="flex-1 h-px bg-overlay/10" aria-hidden="true" /></li>
              {mine.filter(x => x.l.percent >= 100).map(line)}
            </ol>
          </div>
        );
      })}
      {!value.length && <p className="text-xs text-ink-3">Personne n'est prévenu pour l'instant.</p>}
      {value.length < MAX_LEVELS && <button type="button" onClick={onAdd} className={SECONDARY}><Plus size={12} aria-hidden="true" />Ajouter un niveau</button>}
    </section>
  );
}

export function LevelPanel({ value, index, onChange, onRemove, objectives, minutes, ctx, exceptTeam = null }) {
  const l = value[index], set = (k, v) => onChange(value.map((x, i) => (i === index ? { ...x, [k]: v } : x)));
  const box = (k, label, hint) => (
    <label className="flex items-start gap-2 text-xs text-ink-2"><input type="checkbox" checked={!!l[k]} onChange={e => set(k, e.target.checked)} className="accent-primary mt-0.5" /><span><span className="block text-ink-1">{label}</span>{hint && <span className="block text-ink-3">{hint}</span>}</span></label>
  );
  const teams = ctx.teams.filter(t => t.id !== exceptTeam), follow = ids => set('followerIds', ids);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {objectives.length > 1 && <label className="space-y-1"><span className="block text-xs text-ink-3">Délai suivi</span><select value={l.objective} onChange={e => set('objective', e.target.value)} aria-label="Objectif" className={FIELD}>{objectives.map(o => <option key={o} value={o}>{OBJECTIVE[o]}</option>)}</select></label>}
        <label className="space-y-1"><span className="block text-xs text-ink-3">Part du délai</span><span className="flex items-center gap-1 text-xs text-ink-3"><input type="number" min={10} max={500} step={5} value={l.percent || ''} onChange={e => set('percent', parseInt(e.target.value) || 0)} aria-label="Pourcentage du délai" className={`${FIELD} w-20`} /> %</span></label>
      </div>
      <p className="text-xs text-ink-3">100 % = l'échéance ; 50 % = à mi-chemin ; 150 % = dépassée de moitié.</p>
      {!minutes[l.objective] && <p role="alert" className="text-xs text-red-400">Ce délai n'est pas réglé : ce niveau ne jouerait jamais.</p>}
      {twice(value, l) && <p role="alert" className="text-xs text-red-400">Un autre niveau est déjà à ce pourcentage.</p>}
      <div className="space-y-2.5">
        {box('notify', 'Prévenir', 'Les personnes attribuées, sinon l\'équipe, sinon les fondateurs.')}
        {box('raisePriority', 'Monter la priorité')}
        {box('alertChannel', 'Salon d\'escalade')}
      </div>
      {teams.length > 0 && (
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Passer à l'équipe</span>
          <select value={l.teamId || ''} onChange={e => set('teamId', e.target.value ? Number(e.target.value) : null)} className={`${FIELD} w-full`}><option value="">Même équipe</option>{teams.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}</select></label>
      )}
      {ctx.staff.length > 0 && (
        <div className="space-y-1.5">
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Ajouter un observateur</span>
            <select value="" onChange={e => e.target.value && follow([...new Set([...l.followerIds, e.target.value])].slice(0, 10))} className={`${FIELD} w-full`}><option value="">Choisir une personne</option>{ctx.staff.filter(s => !l.followerIds.includes(s.user_id)).map(s => <option key={s.user_id} value={s.user_id} translate="no">{s.username}</option>)}</select></label>
          {l.followerIds.length > 0 && <p className="flex flex-wrap gap-1">{l.followerIds.map(id => { const name = ctx.staff.find(s => s.user_id === id)?.username || id; return <button key={id} type="button" translate="no" onClick={() => follow(l.followerIds.filter(x => x !== id))} aria-label={`Retirer l'observateur ${name}`} className="px-2 py-1 rounded-md border border-overlay/8 text-[11px] text-ink-2 hover:text-red-400">{`${name} ×`}</button>; })}</p>}
        </div>
      )}
      {l.objective === 'nrt' && <p className="text-xs text-ink-3">Pour la prochaine réponse, les niveaux reprennent à chaque nouveau message du demandeur.</p>}
      <button type="button" onClick={onRemove} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer le niveau</button>
    </div>
  );
}
