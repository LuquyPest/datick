import React, { Fragment } from 'react';
import { ACTIONS, CHOICES } from './shared';
import { WAITS } from './RuleSteps';
import { BASES, FIELDS, TIMER, TRIGGERS, isGroup } from './RuleForm';

// A rule read as a sentence (v16): « Quand un ticket est ouvert, si Canal est E-mail, alors Priorité Urgente ».
// Labels come from the form; names typed by people are not translated. ctx: hooks/useRuleContext.js
const label = (list, v) => list.find(x => String(x[0]) === String(v))?.[1];
const named = (list, id, idKey = 'id', nameKey = 'name') => (list || []).find(x => String(x[idKey]) === String(id))?.[nameKey] || `#${id}`;
const Own = ({ children }) => <span translate="no" className="text-ink-1">{children}</span>;
const Said = ({ children }) => <span className="text-ink-1">{children}</span>;
const Join = ({ items, word }) => items.map((x, i) => <Fragment key={i}>{i > 0 && <> <span className="text-ink-3">{word}</span> </>}{x}</Fragment>);
const clip = s => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > 60 ? `${t.slice(0, 57)}…` : t; };

export function duration(minutes) {
  const [n, unit] = minutes % 1440 === 0 ? [minutes / 1440, 'jour(s)'] : minutes % 60 === 0 ? [minutes / 60, 'heure(s)'] : [minutes, 'minute(s)'];
  return <><span className="tabular-nums">{n}</span> <span>{unit}</span></>;
}

function value(field, v, ctx) {
  if (CHOICES[field]) return <Said>{label(CHOICES[field], v) || String(v)}</Said>;
  const names = { stage: () => named(ctx.stages, v, 'key', 'label'), tag: () => named(ctx.tags, v), eventTag: () => named(ctx.tags, v), organization: () => named(ctx.orgs, v), assignee: () => named(ctx.staff, v, 'user_id', 'username') };
  return <Own>{names[field] ? names[field]() : `« ${clip(v)} »`}</Own>;
}
function Condition({ c, ctx }) {
  if (isGroup(c)) return <>(<Conditions list={c.conditions} match={c.match} ctx={ctx} />)</>;
  const text = c.field === 'text';
  return (
    <>
      {c.field === 'customField' ? <Own>{named(ctx.fields, c.fieldId, 'id', 'label')}</Own> : <span>{label(FIELDS, c.field) || c.field}</span>}{' '}
      <span className="text-ink-3">{c.not ? (text ? 'ne contient pas' : 'n\'est pas') : text ? 'contient' : 'est'}</span>{' '}
      {c.values.length ? <Join items={c.values.map(v => value(c.field, v, ctx))} word="ou" /> : '…'}
    </>
  );
}
export const Conditions = ({ list, match, ctx }) => <Join items={list.map((c, i) => <Condition key={i} c={c} ctx={ctx} />)} word={match === 'any' ? 'ou' : 'et'} />;

export function Action({ a, ctx }) {
  const v = a.value;
  if (a.type === 'wait') return <><span>Attendre</span> {v.for === 'delay' ? <Said>{duration(v.minutes || 0)}</Said> : <Said>{label(WAITS, v.for)}</Said>}</>;
  if (a.type === 'parallel') return <><span>En parallèle</span> ({v.branches.map((b, i) => <Fragment key={i}>{i > 0 && ' | '}<Actions list={b.actions} ctx={ctx} /></Fragment>)})</>;
  const people = ids => <Own>{(Array.isArray(ids) ? ids : [ids]).map(id => named(ctx.staff, id, 'user_id', 'username')).join(', ')}</Own>;
  const of = {
    priority: () => <Said>{label(CHOICES.priority, v)}</Said>, type: () => <Said>{label(CHOICES.type, v)}</Said>, urgency: () => <Own>{v}</Own>, impact: () => <Own>{v}</Own>, subject: () => <Own>{v}</Own>,
    team: () => <Own>{named(ctx.teams, v)}</Own>, assign: () => people(v), follower: () => people(v), notify: () => people(v), tagAdd: () => <Own>{named(ctx.tags, v)}</Own>, tagRemove: () => <Own>{named(ctx.tags, v)}</Own>,
    stage: () => <Own>{named(ctx.stages, v, 'key', 'label')}</Own>, grade: () => <Own>{named(ctx.grades, v)}</Own>, tasks: () => <Own>{named(ctx.taskTemplates, v)}</Own>, sla: () => <Own>{named(ctx.slaPolicies, v)}</Own>, skill: () => <Own>{named(ctx.skills, v)}</Own>,
    reply: () => <Own>{`« ${clip(v)} »`}</Own>, note: () => <Own>{`« ${clip(v)} »`}</Own>, channelPost: () => <Own>{`« ${clip(v?.text)} »`}</Own>, sideMail: () => <Own>{v?.address}</Own>, approval: () => people(v?.approverId),
  }[a.type];
  const empty = v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length);
  return <><span>{label(ACTIONS, a.type) || a.type}</span>{of && <> {empty ? '…' : of()}</>}</>;
}
export const Actions = ({ list, ctx }) => <Join items={list.map((a, i) => <Action key={i} a={a} ctx={ctx} />)} word="puis" />;

export function When({ rule: r }) {
  const timer = r.timer || TIMER;
  if (!r.triggers.length) return '…';
  return r.triggers.includes('time')
    ? <><Said>{duration(timer.minutes)}</Said> <span className="text-ink-3">{timer.direction === 'before' ? 'avant' : 'après'}</span> <Said>{label(BASES, timer.basis)}</Said></>
    : <Join items={r.triggers.map(t => <Said key={t}>{label(TRIGGERS, t)}</Said>)} word="ou" />;
}
const Key = ({ children, color }) => <strong className={`font-semibold ${color}`}>{children}</strong>;
export default function RulePhrase({ rule: r, ctx, className = '' }) {
  return (
    <p className={`text-ink-2 wrap-anywhere ${className}`}>
      <Key color="text-primary-light">Quand</Key>{' '}<When rule={r} />
      {r.conditions.length > 0 && <>{' · '}<Key color="text-sky-400">Si</Key> <Conditions list={r.conditions} match={r.match} ctx={ctx} /></>}
      {r.actions.length > 0 && <>{' · '}<Key color="text-emerald-400">Alors</Key> <Actions list={r.actions} ctx={ctx} /></>}
      {r.conditions.length > 0 && r.elseActions?.length > 0 && <>{' · '}<Key color="text-amber-400">Sinon</Key> <Actions list={r.elseActions} ctx={ctx} /></>}
    </p>
  );
}
