import React from 'react';
import { ArrowDown, ArrowUp, GitFork, GripVertical, Hourglass, Plus, Trash2, Zap } from 'lucide-react';
import AddressList from '../AddressList';
import { ACTIONS, CHOICES, Chips, INPUT } from './shared';

// The steps of a rule as blocks (v14.7): actions, « Attendre » and « En parallèle », in order. A block
// is moved with its handle, or with its arrows. A list is named by its path: « actions », « elseActions »,
// or « actions/2/1 » for the second branch of the third step (moveStep).
const MAX_BRANCHES = 5;
export const WAITS = [['delay', 'un délai'], ['reply', 'la réponse du demandeur'], ['tasks', 'la fin des tâches'], ['approval', 'la validation'], ['side', 'la réponse du tiers']];
const UNITS = [[1, 'minutes'], [60, 'heures'], [1440, 'jours']];
export const flat = list => list.flatMap(a => (a.type === 'parallel' ? [a, ...a.value.branches.flatMap(b => flat(b.actions))] : [a]));

// Numbers stay numbers for the server (ids, levels)
const NUMERIC = ['urgency', 'impact', 'team', 'tagAdd', 'tagRemove', 'grade', 'tasks', 'sla', 'skill'];
export const numeric = list => list.map(a => (a.type === 'parallel' ? { ...a, value: { branches: a.value.branches.map(b => ({ ...b, actions: numeric(b.actions) })) } }
  : NUMERIC.includes(a.type) && a.value !== '' ? { ...a, value: Number(a.value) } : a));

// { actions, elseActions } with one step taken from a list to a place of another; null when it cannot go there
export function moveStep(rule, from, i, to, j) {
  const copy = structuredClone({ actions: rule.actions, elseActions: rule.elseActions || [] });
  const at = path => { const [root, step, branch] = path.split('/'); return step === undefined ? copy[root] : copy[root][step]?.value.branches[branch]?.actions; };
  const src = at(from), dst = at(to), step = src?.[i];
  if (!step || !dst || (step.type === 'parallel' && to.includes('/'))) return null;
  src.splice(i, 1);
  dst.splice(src === dst && j > i ? j - 1 : j, 0, step);
  return copy;
}

// The value of an action, by its type
function ActionFields({ a, ctx, onChange }) {
  const set = value => onChange({ ...a, value });
  const sel = (options, label) => (
    <select value={a.value ?? ''} onChange={e => set(e.target.value)} aria-label={label} className={INPUT}>
      <option value="">—</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  let input = null;
  switch (a.type) {
    case 'priority': case 'type': input = sel(CHOICES[a.type], 'Valeur'); break;
    case 'urgency': case 'impact': input = sel([1, 2, 3, 4, 5].map(n => [n, String(n)]), 'Niveau'); break;
    case 'subject': input = sel(ctx.subjects.map(s => [s, s]), 'Sujet'); break;
    case 'team': input = sel(ctx.teams.map(t => [t.id, t.name]), 'Équipe'); break;
    case 'assign': input = sel(ctx.staff.map(s => [s.user_id, s.username]), 'Personne'); break;
    case 'tagAdd': case 'tagRemove': input = sel(ctx.tags.map(t => [t.id, t.name]), 'Tag'); break;
    case 'stage': input = sel(ctx.stages.map(s => [s.key, s.label]), 'Statut'); break;
    case 'grade': input = sel(ctx.grades.map(g => [g.id, g.name]), 'Grade'); break;
    case 'tasks': input = sel((ctx.taskTemplates || []).map(t => [t.id, t.name]), 'Modèle de tâches'); break;
    case 'sla': input = sel((ctx.slaPolicies || []).map(p => [p.id, p.name]), 'Objectif SLA'); break;
    case 'skill': input = sel((ctx.skills || []).map(x => [x.id, x.name]), 'Compétence demandée'); break;
    case 'channelPost': {
      const v = a.value && typeof a.value === 'object' ? a.value : { channelId: '', text: '' };
      input = (<>
        <input value={v.channelId || ''} onChange={e => set({ ...v, channelId: e.target.value.replace(/\D/g, '') })} placeholder="Salon (vide : alertes d'escalade)" aria-label="Identifiant du salon Discord" className={`${INPUT} w-56 font-mono`} />
        <textarea value={v.text || ''} onChange={e => set({ ...v, text: e.target.value })} maxLength={1500} rows={2} aria-label="Texte du message" placeholder="Ticket #{id} ({subject}) pour {requester}, attribué à {assignee}" className={`${INPUT} flex-1 min-w-[min(15rem,100%)]`} />
      </>);
      break;
    }
    case 'sideMail': {
      const v = a.value && typeof a.value === 'object' ? a.value : { address: '', copies: [], subject: '', text: '' };
      input = (<div className="flex-1 min-w-[min(15rem,100%)] grid gap-1.5 sm:grid-cols-2">
        <input type="email" value={v.address || ''} onChange={e => set({ ...v, address: e.target.value })} maxLength={254} placeholder="sav@fournisseur.fr" aria-label="Adresse du tiers" className={INPUT} />
        <AddressList value={v.copies} onChange={copies => set({ ...v, copies })} label="Autres destinataires" placeholder="Autres destinataires, séparés par des virgules" className={INPUT} />
        <input value={v.subject || ''} onChange={e => set({ ...v, subject: e.target.value })} maxLength={150} aria-label="Objet de l'e-mail" placeholder="Ticket #{id} : {subject}" className={`${INPUT} sm:col-span-2`} />
        <textarea value={v.text || ''} onChange={e => set({ ...v, text: e.target.value })} maxLength={2000} rows={3} aria-label="Texte du message" placeholder="Bonjour, pouvez-vous regarder la demande #{id} ?" className={`${INPUT} sm:col-span-2`} />
        <span className="sm:col-span-2 text-[11px] text-ink-3">Le demandeur ne voit pas cet e-mail ; les réponses arrivent dans l'onglet Tiers du ticket.</span>
      </div>);
      break;
    }
    case 'approval': {
      const v = a.value && typeof a.value === 'object' ? a.value : { approverId: '', reason: '' };
      input = (<>
        <select value={v.approverId || ''} onChange={e => set({ ...v, approverId: e.target.value })} aria-label="Personne qui valide" className={INPUT}>
          <option value="">—</option>{ctx.staff.map(s => <option key={s.user_id} value={s.user_id}>{s.username}</option>)}
        </select>
        <textarea value={v.reason || ''} onChange={e => set({ ...v, reason: e.target.value })} maxLength={1000} rows={2} aria-label="Ce qui doit être validé" placeholder="Achat demandé dans le ticket #{id} ({subject})" className={`${INPUT} flex-1 min-w-[min(12rem,100%)]`} />
      </>);
      break;
    }
    case 'follower': case 'notify': input = <Chips options={ctx.staff.map(s => [s.user_id, s.username])} value={Array.isArray(a.value) ? a.value : []} onChange={set} label="Personnes" />; break;
    case 'reply': case 'note': input = <textarea value={a.value || ''} onChange={e => set(e.target.value)} maxLength={2000} rows={2} aria-label="Texte" placeholder={a.type === 'reply' ? 'Bonjour, nous avons bien reçu ta demande…' : 'À traiter avant midi'} className={`${INPUT} flex-1 min-w-[min(15rem,100%)]`} />; break;
    default: input = null;
  }
  return input;
}

const newValue = type => (['webhook', 'close'].includes(type) ? true : type === 'escalate' ? 1 : ['follower', 'notify'].includes(type) ? []
  : type === 'channelPost' ? { channelId: '', text: '' } : type === 'sideMail' ? { address: '', copies: [], subject: '', text: '' } : type === 'approval' ? { approverId: '', reason: '' } : '');

function Duration({ minutes, onChange, label, optional = false }) {
  // The unit chosen stays while typing; at first, the largest that divides the duration
  const [unit, setUnit] = React.useState(() => [1440, 60, 1].find(u => minutes && minutes % u === 0) || 60);
  return (
    <span className="inline-flex items-center gap-1">
      <input type="number" min={1} max={Math.floor(525600 / unit)} value={minutes ? minutes / unit : ''} placeholder={optional ? '∞' : ''} aria-label={label}
        onChange={e => onChange(e.target.value ? Math.max(1, Math.round(Number(e.target.value))) * unit : null)} className={`${INPUT} w-16`} />
      <select value={unit} onChange={e => { const u = Number(e.target.value); setUnit(u); if (minutes) onChange(Math.min(525600, (minutes / unit) * u)); }} aria-label="Unité de la durée" className={INPUT}>
        {UNITS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </span>
  );
}

function WaitFields({ value: w, onChange }) {
  const set = x => onChange({ ...w, ...x });
  return (
    <>
      <select value={w.for} onChange={e => set({ for: e.target.value, minutes: e.target.value === 'delay' ? w.minutes || 60 : null })} aria-label="Ce que la règle attend" className={INPUT}>
        {WAITS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {w.for === 'delay' ? <Duration minutes={w.minutes} onChange={minutes => set({ minutes })} label="Durée de l'attente" /> : (
        <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-ink-3">au plus <Duration key={w.for} minutes={w.minutes} onChange={minutes => set({ minutes })} label="Attente au plus" optional />
          {w.minutes > 0 && <select value={w.then} onChange={e => set({ then: e.target.value })} aria-label="Une fois ce délai passé" className={INPUT}><option value="continue">puis continuer</option><option value="stop">puis arrêter la règle</option></select>}
        </span>
      )}
      {w.minutes > 0 && <label className="inline-flex items-center gap-1 text-xs text-ink-3 min-h-6"><input type="checkbox" checked={!!w.businessHours} onChange={e => set({ businessHours: e.target.checked })} className="accent-primary" /> en heures ouvrées</label>}
    </>
  );
}

// A place between two blocks: shown while a block is being moved
function Gap({ path, at, dnd }) {
  const [over, setOver] = React.useState(false);
  if (!dnd.drag || (dnd.drag.parallel && path.includes('/'))) return <span className="block h-2 ml-4 w-px bg-overlay/15" aria-hidden="true" />;
  return (
    <span aria-hidden="true" className={`block h-5 my-0.5 rounded-md border border-dashed ${over ? 'border-primary bg-primary/20' : 'border-overlay/20'}`}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(false); dnd.drop(path, at); }} />
  );
}

const LOOK = { wait: [Hourglass, 'text-amber-400'], parallel: [GitFork, 'text-sky-400'] };
function Step({ a, i, n, path, ctx, dnd, room, onChange, onRemove }) {
  const [Icon, color] = LOOK[a.type] || [Zap, 'text-primary-light'];
  const branches = a.type === 'parallel' ? a.value.branches : [];
  const setBranch = (b, v) => onChange({ ...a, value: { branches: branches.map((x, j) => (j === b ? v : x)) } });
  return (
    <div className={`rounded-xl border border-overlay/10 bg-overlay/2.5 p-2 ${dnd.drag?.path === path && dnd.drag.i === i ? 'opacity-50' : ''}`}>
      <div className="flex items-start gap-1.5">
        <span className="shrink-0 inline-flex items-center gap-1.5 min-h-7">
          <span draggable onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); dnd.start({ path, i, parallel: a.type === 'parallel' }); }} onDragEnd={dnd.end}
            className="cursor-grab text-ink-4 hover:text-ink-2" title="Glisser pour déplacer"><GripVertical size={14} aria-hidden="true" /></span>
          <Icon size={14} className={`shrink-0 ${color}`} aria-hidden="true" />
        </span>
        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2 min-h-7">
        {a.type === 'wait' ? <><span className="text-xs font-semibold text-ink-2">Attendre</span><WaitFields value={a.value} onChange={v => onChange({ ...a, value: v })} /></>
          : a.type === 'parallel' ? <span className="text-xs font-semibold text-ink-2">En parallèle</span>
            : (<>
              <select value={a.type} onChange={e => onChange({ type: e.target.value, value: newValue(e.target.value) })} aria-label="Action" className={`${INPUT} max-w-full`}>
                {ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <ActionFields a={a} ctx={ctx} onChange={onChange} />
            </>)}
        </div>
        <span className="shrink-0 inline-flex items-center">
          {i > 0 && <button type="button" onClick={() => dnd.move(path, i, path, i - 1)} aria-label={`Monter l'étape ${i + 1}`} className="p-1.5 text-ink-4 hover:text-ink-1"><ArrowUp size={12} /></button>}
          {i < n - 1 && <button type="button" onClick={() => dnd.move(path, i, path, i + 2)} aria-label={`Descendre l'étape ${i + 1}`} className="p-1.5 text-ink-4 hover:text-ink-1"><ArrowDown size={12} /></button>}
          <button type="button" onClick={onRemove} aria-label="Retirer l'action" className="p-1.5 text-ink-3 hover:text-red-400"><Trash2 size={12} /></button>
        </span>
      </div>
      {a.type === 'parallel' && (
        <div className="mt-2 space-y-2">
          <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(min(15rem,100%),1fr))]">
            {branches.map((b, k) => (
              <div key={k} role="group" aria-label={b.name || `Branche ${k + 1}`} className="rounded-lg border border-overlay/10 bg-surface-card p-2 min-w-0">
                <p className="flex items-center gap-1">
                  <input value={b.name} onChange={e => setBranch(k, { ...b, name: e.target.value })} maxLength={60} placeholder={`Branche ${k + 1}`} aria-label={`Nom de la branche ${k + 1}`} className={`${INPUT} flex-1 min-w-0`} />
                  {branches.length > 2 && <button type="button" onClick={() => onChange({ ...a, value: { branches: branches.filter((_, j) => j !== k) } })} aria-label={`Retirer la branche ${k + 1}`} className="p-1.5 text-ink-3 hover:text-red-400"><Trash2 size={12} /></button>}
                </p>
                <StepList list={b.actions} path={`${path}/${i}/${k}`} ctx={ctx} dnd={dnd} room={room} onChange={v => setBranch(k, { ...b, actions: v })} empty="Une branche demande au moins une action" />
              </div>
            ))}
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
            {branches.length < MAX_BRANCHES && room > 0 && <button type="button" onClick={() => onChange({ ...a, value: { branches: [...branches, { name: '', actions: [{ type: 'note', value: '' }] }] } })} className="hover:text-ink-1 inline-flex items-center gap-1 min-h-6"><Plus size={11} /> Ajouter une branche</button>}
            <span>La suite commence quand toutes les branches sont finies.</span>
          </p>
        </div>
      )}
    </div>
  );
}

// room: how many steps the rule can still take (20 in all, those of the branches included)
export default function StepList({ list, path, ctx, dnd, room, onChange, empty }) {
  const add = step => onChange([...list, step]);
  const btn = 'text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1 min-h-6';
  return (
    <div>
      <ol>
        {list.map((a, i) => (
          <li key={i}>
            <Gap path={path} at={i} dnd={dnd} />
            <Step a={a} i={i} n={list.length} path={path} ctx={ctx} dnd={dnd} room={room} onChange={v => onChange(list.map((x, j) => (j === i ? v : x)))} onRemove={() => onChange(list.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ol>
      <Gap path={path} at={list.length} dnd={dnd} />
      {!list.length && empty && <p className="text-[11px] text-ink-4 py-1">{empty}</p>}
      {room > 0 && (
        <p className="flex flex-wrap gap-x-3">
          <button type="button" onClick={() => add({ type: 'priority', value: '' })} className={btn}><Plus size={11} /> Ajouter une action</button>
          <button type="button" onClick={() => add({ type: 'wait', value: { for: 'delay', minutes: 60, businessHours: false, then: 'continue' } })} className={btn}><Hourglass size={11} /> Attendre</button>
          {!path.includes('/') && room > 2 && <button type="button" onClick={() => add({ type: 'parallel', value: { branches: [{ name: '', actions: [{ type: 'note', value: '' }] }, { name: '', actions: [{ type: 'note', value: '' }] }] } })} className={btn}><GitFork size={11} /> En parallèle</button>}
        </p>
      )}
    </div>
  );
}
