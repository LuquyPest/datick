import React from 'react';
import { ArrowDown, ArrowUp, GitFork, GripVertical, Hourglass, Plus, Trash2, Zap } from 'lucide-react';
import AddressList from '../AddressList';
import { Popover } from '../FilterChips';
import { SECONDARY } from '../RecordPage';
import { translateText } from '../../i18n';
import { ACTION_GROUPS, CHOICES, Chips, INPUT } from './shared';
import { Action } from './RulePhrase';

// The steps of a rule (v14.7): actions, « Attendre » and « En parallèle », in order. A list is named by
// its path: « actions », « elseActions », or « actions/2/1 » for the second branch of the third step.
// v18.1: each step is read on a card (StepCards) and opened alone beside the rule (StepPanel); a card is
// moved with its handle, or with the buttons of its panel. A step is named « path:index ».
const MAX_BRANCHES = 5;
export const WAITS = [['delay', 'un délai'], ['reply', 'la réponse du demandeur'], ['tasks', 'la fin des tâches'], ['approval', 'la validation'], ['side', 'la réponse du tiers']];
const UNITS = [[1, 'minutes'], [60, 'heures'], [1440, 'jours']];
export const flat = list => list.flatMap(a => (a.type === 'parallel' ? [a, ...a.value.branches.flatMap(b => flat(b.actions))] : [a]));

// Numbers stay numbers for the server (ids, levels)
const NUMERIC = ['urgency', 'impact', 'team', 'tagAdd', 'tagRemove', 'grade', 'tasks', 'sla', 'skill'];
export const numeric = list => list.map(a => (a.type === 'parallel' ? { ...a, value: { branches: a.value.branches.map(b => ({ ...b, actions: numeric(b.actions) })) } }
  : NUMERIC.includes(a.type) && a.value !== '' ? { ...a, value: Number(a.value) } : a));

const listAt = (copy, path) => { const [root, step, branch] = path.split('/'); return step === undefined ? copy[root] : copy[root]?.[step]?.value?.branches?.[branch]?.actions; };
const copyOf = rule => structuredClone({ actions: rule.actions, elseActions: rule.elseActions || [] });
export const split = key => { const at = key.lastIndexOf(':'); return [key.slice(0, at), Number(key.slice(at + 1))]; };
export const stepAt = (rule, key) => { if (!key.includes(':')) return null; const [path, i] = split(key); return listAt({ actions: rule.actions, elseActions: rule.elseActions || [] }, path)?.[i] || null; };
// Where a step is, after others moved around it
function keyOf(copy, step) {
  for (const root of ['actions', 'elseActions']) for (const [i, a] of copy[root].entries()) {
    if (a === step) return `${root}:${i}`;
    if (a.type === 'parallel') for (const [b, x] of a.value.branches.entries()) { const j = x.actions.indexOf(step); if (j >= 0) return `${root}/${i}/${b}:${j}`; }
  }
  return null;
}
// Each returns { value: { actions, elseActions }, key: the step to open }, or null when it cannot be done
export function moveStep(rule, from, i, to, j) {
  const copy = copyOf(rule), src = listAt(copy, from), dst = listAt(copy, to), step = src?.[i];
  if (!step || !dst || (step.type === 'parallel' && to.includes('/'))) return null;
  src.splice(i, 1);
  dst.splice(src === dst && j > i ? j - 1 : j, 0, step);
  return { value: copy, key: keyOf(copy, step) };
}
export function changeStep(rule, key, step) {
  const copy = copyOf(rule), [path, i] = split(key), list = listAt(copy, path);
  if (!list?.[i]) return null;
  if (step) list[i] = step; else list.splice(i, 1);
  return { value: copy, key: step ? key : list.length ? `${path}:${Math.max(0, i - 1)}` : 'quand' };
}
export function addStep(rule, path, step) {
  const copy = copyOf(rule), list = listAt(copy, path);
  if (!list) return null;
  list.push(step);
  return { value: copy, key: `${path}:${list.length - 1}` };
}
// The lists a step can be in, with what to call them: what dragging does, without a mouse
export function placesOf(rule, step) {
  const out = [];
  for (const [root, name] of [['actions', 'Alors'], ...(rule.conditions.length ? [['elseActions', 'Sinon']] : [])]) {
    out.push([root, name]);
    if (step.type !== 'parallel') (rule[root] || []).forEach((a, i) => { if (a.type === 'parallel') a.value.branches.forEach((b, k) => out.push([`${root}/${i}/${k}`, name, `Étape ${i + 1}`, b.name, `Branche ${k + 1}`])); });
  }
  return out;
}
// Still to be filled in: the server would refuse it
export const missing = a => (a.type === 'approval' ? !a.value?.approverId || !a.value?.reason : a.type === 'sideMail' ? !a.value?.address || !a.value?.subject || !a.value?.text : a.type === 'channelPost' ? !a.value?.text
  : a.type === 'wait' ? false : a.type === 'parallel' ? a.value.branches.some(b => !b.actions.length) : a.value === '' || a.value === null || a.value === undefined || (Array.isArray(a.value) && !a.value.length));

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
const BRANCH = () => ({ name: '', actions: [{ type: 'note', value: '' }] });
export const CARD = 'w-full flex items-center gap-3 text-left rounded-xl border bg-surface-card px-3.5 py-2.5 transition-colors';
export const cardLine = on => (on ? 'border-primary ring-1 ring-primary/40' : 'border-overlay/10 hover:border-overlay/25');

// What a step can be, by what it touches; « En parallèle » only at the first level
function AddStep({ path, room, onAdd }) {
  const item = (label, step, close, Icon) => <button key={label} type="button" onClick={() => { close(); onAdd(path, step); }} className="w-full text-left px-2 py-1.5 rounded-lg text-xs text-ink-2 hover:text-ink-1 hover:bg-overlay/6 inline-flex items-center gap-1.5">{Icon && <Icon size={12} className="shrink-0 text-ink-3" aria-hidden="true" />}{label}</button>;
  return (
    <Popover label="Choisir une étape" className={SECONDARY} button={<><Plus size={12} aria-hidden="true" />Ajouter une étape</>}>
      {close => (
        <div className="max-h-80 overflow-y-auto p-1 w-64 max-w-full space-y-2">
          {ACTION_GROUPS.map(([title, list]) => <div key={title} role="group" aria-label={title}><p className="px-2 py-1 text-[11px] font-semibold text-ink-3">{title}</p>{list.map(([type, label]) => item(label, { type, value: newValue(type) }, close))}</div>)}
          <div role="group" aria-label="La suite"><p className="px-2 py-1 text-[11px] font-semibold text-ink-3">La suite</p>
            {item('Attendre', { type: 'wait', value: { for: 'delay', minutes: 60, businessHours: false, then: 'continue' } }, close, Hourglass)}
            {!path.includes('/') && room > 2 && item('En parallèle', { type: 'parallel', value: { branches: [BRANCH(), BRANCH()] } }, close, GitFork)}
          </div>
        </div>
      )}
    </Popover>
  );
}

// The steps of a list, one card each. said: what the last try-out says of this list ('yes', 'no', or null)
// room: how many steps the rule can still take (20 in all, those of the branches included)
export default function StepCards({ list, path, ctx, dnd, room, open, onOpen, onAdd, said, empty }) {
  return (
    <div>
      <ol>
        {list.map((a, i) => {
          const key = `${path}:${i}`, [Icon, color] = LOOK[a.type] || [Zap, 'text-primary-light'], dragged = dnd.drag?.path === path && dnd.drag.i === i;
          return (
            <li key={i}>
              <Gap path={path} at={i} dnd={dnd} />
              <div className={`flex items-center gap-1 ${dragged ? 'opacity-50' : ''}`}>
                <span draggable onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); dnd.start({ path, i, parallel: a.type === 'parallel' }); }} onDragEnd={dnd.end}
                  className="shrink-0 cursor-grab text-ink-4 hover:text-ink-2" title="Glisser pour déplacer"><GripVertical size={14} aria-hidden="true" /></span>
                <button type="button" onClick={() => onOpen(key)} aria-pressed={open === key} className={`${CARD} ${cardLine(open === key)}`}>
                  <Icon size={17} className={`shrink-0 ${color}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1"><span className="block text-[11px] text-ink-3">{`Étape ${i + 1}`}</span>
                    <span className="block text-sm text-ink-2 line-clamp-2 wrap-anywhere">{a.type === 'parallel' ? 'En parallèle' : <Action a={a} ctx={ctx} />}</span></span>
                  {missing(a) ? <span className="shrink-0 text-[11px] font-medium text-amber-400">À compléter</span>
                    : said && <span className={`shrink-0 text-[11px] font-medium ${said === 'yes' ? 'text-emerald-400' : 'text-ink-3'}`}>{said === 'yes' ? 'Se ferait' : 'Pas concernée'}</span>}
                </button>
              </div>
              {a.type === 'parallel' && (
                <div className="mt-2 ml-5 grid gap-2 grid-cols-[repeat(auto-fit,minmax(min(14rem,100%),1fr))]">
                  {a.value.branches.map((b, k) => (
                    <div key={k} role="group" aria-label={b.name || `Branche ${k + 1}`} className="rounded-xl border border-dashed border-overlay/15 p-2 min-w-0">
                      <p className="text-xs font-semibold text-ink-2 px-1" translate={b.name ? 'no' : undefined}>{b.name || `Branche ${k + 1}`}</p>
                      <StepCards list={b.actions} path={`${path}/${i}/${k}`} ctx={ctx} dnd={dnd} room={room} open={open} onOpen={onOpen} onAdd={onAdd} said={said} empty="Une branche demande au moins une action" />
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <Gap path={path} at={list.length} dnd={dnd} />
      {!list.length && empty && <p className="text-xs text-ink-3 pb-2">{empty}</p>}
      {room > 0 && <div className="ml-5"><AddStep path={path} room={room} onAdd={onAdd} /></div>}
    </div>
  );
}

// One step, opened: what it does, its place, its removal. n: how many steps its list has
export function StepPanel({ a, step, n, ctx, room, places, onChange, onMove, onSend, onRemove }) {
  const [path, i] = split(step), branches = a.type === 'parallel' ? a.value.branches : [];
  const setBranches = list => onChange({ ...a, value: { branches: list } });
  return (
    <div className="space-y-3">
      {a.type === 'wait' ? <div className="flex flex-wrap items-center gap-2"><WaitFields value={a.value} onChange={v => onChange({ ...a, value: v })} /></div>
        : a.type === 'parallel' ? (
          <div className="space-y-2">
            {branches.map((b, k) => (
              <p key={k} className="flex items-center gap-1">
                <input value={b.name} onChange={e => setBranches(branches.map((x, j) => (j === k ? { ...b, name: e.target.value } : x)))} maxLength={60} placeholder={`Branche ${k + 1}`} aria-label={`Nom de la branche ${k + 1}`} className={`${INPUT} flex-1 min-w-0`} />
                {branches.length > 2 && <button type="button" onClick={() => setBranches(branches.filter((_, j) => j !== k))} aria-label={`Retirer la branche ${k + 1}`} className="p-1.5 text-ink-3 hover:text-red-400"><Trash2 size={13} /></button>}
              </p>
            ))}
            {branches.length < MAX_BRANCHES && room > 0 && <button type="button" onClick={() => setBranches([...branches, BRANCH()])} className={SECONDARY}><Plus size={12} aria-hidden="true" />Ajouter une branche</button>}
            <p className="text-xs text-ink-3">La suite commence quand toutes les branches sont finies.</p>
          </div>
        ) : (<>
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Action</span>
            <select value={a.type} onChange={e => onChange({ type: e.target.value, value: newValue(e.target.value) })} aria-label="Action" className={`${INPUT} w-full py-2`}>
              {ACTION_GROUPS.map(([title, list]) => <optgroup key={title} label={title}>{list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2"><ActionFields a={a} ctx={ctx} onChange={onChange} /></div>
        </>)}
      {places.length > 1 && (
        <label className="block space-y-1 pt-3 border-t border-overlay/6"><span className="block text-xs text-ink-3">Déplacer vers</span>
          <select value={path} onChange={e => onSend(e.target.value)} aria-label="Déplacer vers" translate="no" className={`${INPUT} w-full py-2`}>
            {places.map(([to, root, at, name, branch]) => <option key={to} value={to}>{[translateText(root), at && translateText(at), branch && (name || translateText(branch))].filter(Boolean).join(' · ')}</option>)}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-2 pt-3 border-t border-overlay/6">
        {i > 0 && <button type="button" onClick={() => onMove(i - 1)} className={SECONDARY}><ArrowUp size={12} aria-hidden="true" />Monter</button>}
        {i < n - 1 && <button type="button" onClick={() => onMove(i + 2)} className={SECONDARY}><ArrowDown size={12} aria-hidden="true" />Descendre</button>}
        <button type="button" onClick={onRemove} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Retirer l'étape</button>
      </div>
    </div>
  );
}
