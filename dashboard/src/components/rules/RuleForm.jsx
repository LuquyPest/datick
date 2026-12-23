import React, { useEffect, useState } from 'react';
import { Clock, Loader2, Plus, Trash2, Copy, Filter, RefreshCw, SlidersHorizontal } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../../utils/format';
import { CHOICES, Chips, INPUT } from './shared';
import { valuesOf } from '../TicketField';
import StepCards, { CARD, StepPanel, addStep, cardLine, changeStep, flat, moveStep, numeric, placesOf, split, stepAt } from './RuleSteps';
import { Conditions, When } from './RulePhrase';
import { ask } from '../../utils/ask';

// The form of a rule (v5.2, utils/ruleEngine.js): WHEN · IF · THEN, on its own page since v16 (pages/RulePage.jsx)
// v12 (ROADMAP 2.5): nested groups of conditions, SINON, new triggers, runs per ticket, versions, simulation
export const TRIGGERS = [['created', 'Un ticket est ouvert'], ['member_reply', 'Le demandeur écrit'], ['staff_reply', 'Le staff répond'], ['stage', 'Le statut change'], ['priority', 'La priorité change'],
  ['tag_added', 'Un tag est ajouté'], ['tag_removed', 'Un tag est retiré'], ['assigned', 'Quelqu\'un est attribué'], ['unassigned', 'Quelqu\'un n\'est plus attribué'], ['sla_warning', 'Une échéance SLA approche'],
  ['time', 'Le temps passe'], ['webhook', 'Appel du webhook entrant']];
// Each of these is a moment of its own: not combined with another trigger
const ALONE = ['time', 'webhook'];
export const BASES = [['created', 'l\'ouverture'], ['stage', 'le dernier changement de statut'], ['last_member', 'le dernier message du demandeur'], ['last_staff', 'la dernière réponse du staff'],
  ['last_activity', 'la dernière activité'], ['last_message', 'le dernier message'], ['tto_due', 'l\'échéance de prise en charge'], ['ttr_due', 'l\'échéance de résolution'], ['nrt_due', 'l\'échéance de prochaine réponse']];
const DUE = ['tto_due', 'ttr_due', 'nrt_due'];
export const FIELDS = [['channel', 'Canal'], ['address', 'Adresse de réception'], ['type', 'Type'], ['subject', 'Sujet'], ['text', 'Mots dans le message'], ['requester', 'Demandeur'],
  ['priority', 'Priorité'], ['stage', 'Statut'], ['tag', 'Tag'], ['hours', 'Horaires'], ['language', 'Langue du demandeur'], ['organization', 'Organisation'], ['customField', 'Champ personnalisé'], ['assigned', 'Attribué'], ['resolved', 'Résolu'],
  ['assignee', 'Personne attribuée'], ['eventTag', 'Tag ajouté ou retiré'], ['slaObjective', 'Objectif SLA qui approche']];
const FREE = { customField: 'valeur, autre valeur', text: 'remboursement, carte refusée', requester: '@client.fr, Paul', address: 'support@exemple.fr' };

function ConditionRow({ c, ctx, onChange, onRemove }) {
  const opts = CHOICES[c.field] || (c.field === 'stage' ? ctx.stages.map(s => [s.key, s.label]) : ['tag', 'eventTag'].includes(c.field) ? ctx.tags.map(t => [t.id, t.name]) : c.field === 'assignee' ? ctx.staff.map(s => [s.user_id, s.username]) : c.field === 'organization' ? (ctx.orgs || []).map(o => [o.id, o.name]) : c.field === 'subject' ? ctx.subjects.map(s => [s, s]) : c.field === 'customField' ? valuesOf((ctx.fields || []).find(f => f.id === c.fieldId)) : null);
  return (
    <div className="flex flex-wrap items-center gap-2 bg-overlay/2.5 rounded-lg px-2 py-1.5">
      <select value={c.field} onChange={e => onChange({ field: e.target.value, not: false, values: [] })} aria-label="Champ de la condition" className={INPUT}>
        {FIELDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {c.field === 'customField' && (
        <select value={c.fieldId ?? ''} onChange={e => onChange({ ...c, fieldId: e.target.value ? Number(e.target.value) : '', values: [] })} aria-label="Champ personnalisé" className={INPUT}>
          <option value="">—</option>{(ctx.fields || []).map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      )}
      <select value={c.not ? 'not' : 'is'} onChange={e => onChange({ ...c, not: e.target.value === 'not' })} aria-label="Sens de la condition" className={INPUT}>
        <option value="is">{c.field === 'text' ? 'contient' : 'est'}</option><option value="not">{c.field === 'text' ? 'ne contient pas' : 'n\'est pas'}</option>
      </select>
      {opts && !opts.length ? <span className="text-xs text-ink-3">Rien à choisir pour l'instant dans cet espace.</span> : opts ? <Chips options={opts} value={c.values} onChange={v => onChange({ ...c, values: v })} single={['hours', 'assigned', 'resolved'].includes(c.field)} label="Valeurs" />
        : <input value={c.field === 'text' ? (c.values[0] || '') : c.values.join(', ')} placeholder={FREE[c.field]} aria-label="Valeurs (séparées par des virgules)"
          onChange={e => onChange({ ...c, values: c.field === 'text' ? [e.target.value] : e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} className={`${INPUT} flex-1 min-w-48`} />}
      <button type="button" onClick={onRemove} aria-label="Retirer la condition" className="ml-auto p-1 text-ink-3 hover:text-red-400"><Trash2 size={12} /></button>
    </div>
  );
}

export const TIMER = { basis: 'last_staff', minutes: 2880, direction: 'after', businessHours: true };
function TimerFields({ timer, onChange }) {
  const set = (k, v) => onChange({ ...timer, [k]: v });
  const due = DUE.includes(timer.basis);
  const h = Math.floor(timer.minutes / 60), m = timer.minutes % 60;
  const setDur = (hh, mm) => set('minutes', Math.max(1, (parseInt(hh) || 0) * 60 + (parseInt(mm) || 0)));
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2 bg-overlay/2.5 rounded-lg px-2 py-1.5">
      <input type="number" min={0} max={8760} value={h} onChange={e => setDur(e.target.value, m)} aria-label="Délai : heures" className={`${INPUT} w-16`} /> h
      <input type="number" min={0} max={59} value={m} onChange={e => setDur(h, e.target.value)} aria-label="Délai : minutes" className={`${INPUT} w-14`} /> min
      <select value={due ? timer.direction : 'after'} onChange={e => set('direction', e.target.value)} disabled={!due} aria-label="Avant ou après" className={INPUT}>
        <option value="after">après</option><option value="before">avant</option>
      </select>
      <select value={timer.basis} onChange={e => onChange({ ...timer, basis: e.target.value, direction: DUE.includes(e.target.value) ? timer.direction : 'after' })} aria-label="Point de départ" className={INPUT}>
        {BASES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <label className="inline-flex items-center gap-1"><input type="checkbox" checked={timer.businessHours} onChange={e => set('businessHours', e.target.checked)} className="accent-primary" />en heures ouvrées</label>
      <span className="w-full text-[11px] text-ink-4">Vérifié toutes les 5 minutes ; une fois par ticket, puis à nouveau si le point de départ change (nouvelle réponse, nouveau statut).</span>
    </div>
  );
}

export const isGroup = c => !c.field && Array.isArray(c.conditions);
const leaves = list => list.reduce((n, c) => n + (isGroup(c) ? leaves(c.conditions) : 1), 0);
const groups = list => list.reduce((n, c) => n + (isGroup(c) ? 1 + groups(c.conditions) : 0), 0);
// A condition without a value: the server would refuse it
export const unfilled = list => list.some(c => (isGroup(c) ? !c.conditions.length || unfilled(c.conditions) : !c.values.some(v => String(v).trim()) || (c.field === 'customField' && !c.fieldId)));
export const bodyOf = r => ({
  name: r.name, triggers: r.triggers, match: r.match, stop: r.stop, active: r.active, conditions: r.conditions, timer: r.triggers.includes('time') ? r.timer : null,
  actions: numeric(r.actions), elseActions: r.conditions.length ? numeric(r.elseActions || []) : [], maxRuns: r.maxRuns ? Number(r.maxRuns) : null,
});
const NEW_CONDITION = { field: 'channel', not: false, values: [] };

// v12: conditions and groups of conditions (3 levels counting the rule, 10 groups, 20 conditions)
function ConditionList({ list, ctx, depth, full, onChange }) {
  const set = (i, v) => onChange(list.map((x, j) => (j === i ? v : x)));
  const drop = i => onChange(list.filter((_, j) => j !== i));
  return (
    <div className="space-y-1.5">
      {list.map((c, i) => (isGroup(c) ? (
        <div key={i} className="border border-overlay/10 rounded-lg p-2 space-y-1.5" role="group" aria-label="Groupe de conditions">
          <p className="text-[11px] text-ink-3 flex items-center gap-2">Groupe :
            <select value={c.match} onChange={e => set(i, { ...c, match: e.target.value })} aria-label="Toutes ou au moins une condition du groupe" className={INPUT}>
              <option value="all">toutes les conditions</option><option value="any">au moins une condition</option>
            </select>
            <button type="button" onClick={() => drop(i)} aria-label="Retirer le groupe" className="ml-auto p-1 text-ink-3 hover:text-red-400"><Trash2 size={12} /></button>
          </p>
          <ConditionList list={c.conditions} ctx={ctx} depth={depth + 1} full={full} onChange={v => set(i, { ...c, conditions: v })} />
        </div>
      ) : <ConditionRow key={i} c={c} ctx={ctx} onChange={v => set(i, v)} onRemove={() => drop(i)} />))}
      <span className="inline-flex flex-wrap gap-3">
        {!full.leaves && <button type="button" onClick={() => onChange([...list, NEW_CONDITION])} className="text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={11} /> Ajouter une condition</button>}
        {depth < 3 && !full.groups && !full.leaves && <button type="button" onClick={() => onChange([...list, { match: 'any', conditions: [NEW_CONDITION] }])} className="text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={11} /> Ajouter un groupe</button>}
      </span>
    </div>
  );
}

// The result of a test: each condition (and group), held or not
export function TestTree({ results, depth = 0 }) {
  return results.map((c, i) => (c.results ? (
    <div key={i} style={{ marginLeft: depth * 12 }}>
      <p className={c.ok ? 'text-emerald-300' : 'text-red-300'}>{`${c.ok ? '✓' : '✗'} ${c.group === 'any' ? 'Groupe (au moins une)' : 'Groupe (toutes)'}`}</p>
      <TestTree results={c.results} depth={depth + 1} />
    </div>
  ) : <p key={i} style={{ marginLeft: depth * 12 }} className={c.ok ? 'text-emerald-300' : 'text-red-300'}>{`${c.ok ? '✓' : '✗'} ${FIELDS.find(f => f[0] === c.field)?.[1] || c.field}`}</p>));
}

const fmt = d => (d ? fmtDate(d) : '');
const absolute = url => (url && url.startsWith('/') ? `${window.location.origin}${url}` : url);

// v12: the versions of a saved rule, and going back to one of them
export function Versions({ rule, busy, onRestore }) {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(`/rules/${rule.id}/versions`).then(r => setList(r.data.versions || [])).catch(() => setList([])); }, [rule.id]);
  if (list === null) return <Loader2 size={14} className="animate-spin text-ink-4" />;
  if (!list.length) return <p className="text-[11px] text-ink-4">Aucune version enregistrée pour l'instant (une par enregistrement).</p>;
  return (
    <ul className="text-xs space-y-1" aria-label="Versions de la règle">
      {list.map((v, i) => (
        <li key={v.id} className="flex flex-wrap items-center gap-2 bg-overlay/2.5 rounded-lg px-2 py-1">
          <span className="text-ink-2">{fmt(v.at)}</span>
          {v.by && <span className="text-ink-3">{v.by}</span>}
          <span className="text-ink-3">{`${v.rule.conditions?.length || 0} condition(s), ${(v.rule.actions?.length || 0) + (v.rule.elseActions?.length || 0)} action(s)`}</span>
          {i === 0 ? <span className="ml-auto text-[11px] text-ink-3">Version actuelle</span>
            : <button type="button" disabled={busy} onClick={async () => await ask('Revenir à cette version de la règle ?') && onRestore(v.id)} className="ml-auto px-2 py-0.5 rounded-md border border-overlay/8 text-ink-2 hover:text-ink-1">Restaurer</button>}
        </li>
      ))}
    </ul>
  );
}

export const hasActions = r => !!(r.actions.length || (r.conditions.length && (r.elseActions || []).length));

// v18.1: what is opened beside the rule: « quand », « si », « limites » or a step (« actions:0 »)
export const PARTS = { quand: 'Quand la règle se lance', si: 'À quelles conditions', limites: 'Limites' };
export const opened = (rule, key) => ((key && Object.hasOwn(PARTS, key)) || (key && stepAt(rule, key)) ? key : 'quand');

const LINK = <span className="block h-4 ml-6 w-px bg-overlay/25" aria-hidden="true" />;
function Part({ id, kind, icon: Icon, open, onOpen, badge, children }) {
  return (
    <button type="button" onClick={() => onOpen(id)} aria-pressed={open === id} className={`${CARD} ${cardLine(open === id)}`}>
      <Icon size={17} className="shrink-0 text-primary-light" aria-hidden="true" />
      <span className="min-w-0 flex-1"><span className="block text-[11px] text-ink-3">{kind}</span><span className="block text-sm text-ink-2 line-clamp-3 wrap-anywhere">{children}</span></span>
      {badge}
    </button>
  );
}
const Lane = ({ title, hint, children }) => <section aria-label={title} className="rounded-2xl border border-overlay/10 p-3 min-w-0"><h2 className="text-xs font-semibold text-ink-2">{title}</h2>{hint && <p className="text-xs text-ink-3">{hint}</p>}{children}</section>;

// The rule as a diagram. test: the result of the last try-out, or null
export function RuleFlow({ rule: r, ctx, open, test, onOpen, onChange }) {
  const [drag, setDrag] = useState(null);
  const apply = m => { if (m) { onChange({ ...r, ...m.value }); onOpen(m.key); } };
  const move = (from, i, to, j) => apply(moveStep(r, from, i, to, j));
  const dnd = { drag, start: setDrag, end: () => setDrag(null), drop: (to, j) => { if (drag) move(drag.path, drag.i, to, j); setDrag(null); } };
  const shared = { ctx, dnd, open, onOpen, onAdd: (path, step) => { const m = addStep(r, path, step); if (m) { onChange({ ...r, ...m.value }); onOpen(m.key, true); } } };
  const said = branch => (test ? (test.matched === (branch === 'then') ? 'yes' : 'no') : null);
  return (
    <div>
      <Part id="quand" kind="Quand" icon={Clock} open={open} onOpen={onOpen}><When rule={r} /></Part>
      {LINK}
      <Part id="si" kind="Si" icon={Filter} open={open} onOpen={onOpen} badge={unfilled(r.conditions) ? <span className="shrink-0 text-[11px] font-medium text-amber-400">À compléter</span> : test && r.conditions.length > 0 && <span className={`shrink-0 text-[11px] font-medium ${test.matched ? 'text-emerald-400' : 'text-red-400'}`}>{test.matched ? 'Remplies' : 'Non remplies'}</span>}>
        {r.conditions.length ? <Conditions list={r.conditions} match={r.match} ctx={ctx} /> : 'Tous les tickets, sans condition'}
      </Part>
      {LINK}
      <div className={r.conditions.length ? 'grid gap-3 xl:grid-cols-2 items-start' : ''}>
        <Lane title="Alors"><StepCards {...shared} list={r.actions} path="actions" room={20 - flat(r.actions).length} said={said('then')} empty={r.conditions.length ? 'Rien (seulement « Sinon »)' : 'Ajoute au moins une étape'} /></Lane>
        {r.conditions.length > 0 && <Lane title="Sinon" hint="Quand les conditions ne sont pas remplies"><StepCards {...shared} list={r.elseActions || []} path="elseActions" room={20 - flat(r.elseActions || []).length} said={said('else')} empty="Rien" /></Lane>}
      </div>
      {LINK}
      <Part id="limites" kind="Limites" icon={SlidersHorizontal} open={open} onOpen={onOpen}>
        <span>{r.stop ? 'Les règles suivantes ne s\'appliquent pas' : 'Les règles suivantes s\'appliquent aussi'}</span>{r.maxRuns > 0 && <>{' · '}<span>{`${r.maxRuns} fois au plus par ticket`}</span></>}
      </Part>
    </div>
  );
}

const MOMENTS = [['Le ticket', ['created', 'stage', 'priority', 'tag_added', 'tag_removed']], ['Les personnes', ['member_reply', 'staff_reply', 'assigned', 'unassigned']], ['Sans intervention', ['sla_warning', 'time', 'webhook']]];

// What is opened, alone. saved: the rule as it is on the server (its webhook address), or null
export function RulePanel({ rule: r, saved, ctx, open, busy, onOpen, onChange, onSecret }) {
  const set = (k, v) => onChange({ ...r, [k]: v });
  const apply = m => { if (m) { onChange({ ...r, ...m.value }); onOpen(m.key); } };
  if (open === 'quand') {
    // « Le temps passe » and the incoming webhook are triggers of their own
    const toggle = t => set('triggers', r.triggers.includes(t) ? r.triggers.filter(x => x !== t) : ALONE.includes(t) ? [t] : [...r.triggers.filter(x => !ALONE.includes(x)), t]);
    return (
      <div className="space-y-3">
        {MOMENTS.map(([title, list]) => (
          <fieldset key={title} className="space-y-0.5"><legend className="text-[11px] font-semibold text-ink-3 mb-1">{title}</legend>
            {list.map(t => <label key={t} className="flex items-center gap-2 py-1 text-sm text-ink-2"><input type="checkbox" checked={r.triggers.includes(t)} onChange={() => toggle(t)} className="accent-primary" />{TRIGGERS.find(x => x[0] === t)[1]}</label>)}
          </fieldset>
        ))}
        <p className="text-xs text-ink-3">« Le temps passe » et « Appel du webhook entrant » se choisissent seuls.</p>
        {r.triggers.includes('time') && <TimerFields timer={r.timer || TIMER} onChange={v => set('timer', v)} />}
        {r.triggers.includes('sla_warning') && <p className="text-[11px] text-ink-4">Dans le dernier quart du temps d'un objectif (prise en charge, résolution, prochaine réponse), une fois par échéance. Vérifié toutes les 5 minutes.</p>}
        {r.triggers.includes('webhook') && (
          <div className="text-[11px] text-ink-3 bg-overlay/2.5 rounded-lg px-2 py-1.5 space-y-1">
            {saved?.hookUrl ? (<>
              <p className="flex flex-wrap items-center gap-1.5">Adresse :
                <code className="font-mono text-ink-2 break-all">{absolute(saved?.hookUrl)}</code>
                <button type="button" onClick={() => navigator.clipboard?.writeText(absolute(saved?.hookUrl)).then(() => toast.success('Copié'))} aria-label="Copier l'adresse du webhook entrant" className="p-1 text-ink-3 hover:text-ink-1"><Copy size={11} /></button>
                <button type="button" disabled={busy} onClick={async () => await ask('Créer une nouvelle adresse ? L\'ancienne ne fonctionnera plus.') && onSecret()} className="px-2 py-0.5 rounded-md border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1"><RefreshCw size={11} /> Nouvelle adresse</button>
              </p>
              <p>{'POST en JSON : { "ticket": 123, "message": "texte facultatif" }. La règle s\'applique à ce ticket s\'il est ouvert ; le message sert aux conditions « Mots dans le message ».'}</p>
            </>) : <p>L'adresse du webhook apparaît une fois la règle enregistrée.</p>}
          </div>
        )}
      </div>
    );
  }
  if (open === 'si') {
    return (
      <div className="space-y-3">
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Il faut remplir</span>
          <select value={r.match} onChange={e => set('match', e.target.value)} aria-label="Toutes ou au moins une condition" className={`${INPUT} w-full py-2`}>
            <option value="all">toutes les conditions</option><option value="any">au moins une condition</option>
          </select></label>
        <ConditionList list={r.conditions} ctx={ctx} depth={1} full={{ leaves: leaves(r.conditions) >= 20, groups: groups(r.conditions) >= 10 }} onChange={v => set('conditions', v)} />
        {!r.conditions.length && <p className="text-xs text-ink-3">Sans condition, la règle vaut pour tous les tickets.</p>}
      </div>
    );
  }
  if (open === 'limites') {
    return (
      <div className="space-y-3">
        <label className="flex items-start gap-2 text-sm text-ink-2"><input type="checkbox" checked={r.stop} onChange={e => set('stop', e.target.checked)} className="accent-primary mt-1" />Arrêter après cette règle (les suivantes ne s'appliquent pas)</label>
        <label className="flex flex-wrap items-center gap-1.5 text-sm text-ink-2">Au plus
          <input type="number" min={1} max={1000} value={r.maxRuns ?? ''} onChange={e => set('maxRuns', e.target.value ? Number(e.target.value) : null)} placeholder="∞" aria-label="Nombre maximal d'exécutions par ticket" className={`${INPUT} w-20`} />
          fois par ticket (vide : sans limite)</label>
        <p className="text-xs text-ink-3">Une règle ne s'applique pas plus de 20 fois en une heure au même ticket (protection contre les boucles).</p>
      </div>
    );
  }
  const a = stepAt(r, open), [path, i] = split(open), root = path.split('/')[0], parts = path.split('/');
  const siblings = parts.length > 1 ? r[root][parts[1]].value.branches[parts[2]].actions : r[root] || [];
  return <StepPanel key={open} a={a} step={open} n={siblings.length} ctx={ctx} places={placesOf(r, a)} onSend={to => apply(moveStep(r, path, i, to, Infinity))} room={20 - flat(r[root]).length} onChange={v => apply(changeStep(r, open, v))} onMove={j => apply(moveStep(r, path, i, path, j))} onRemove={() => apply(changeStep(r, open, null))} />;
}
