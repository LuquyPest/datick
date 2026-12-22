import React, { useEffect, useState } from 'react';
import { Workflow, Loader2, Plus, Trash2, ArrowUp, ArrowDown, FlaskConical, History, Copy, RefreshCw, ListChecks } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useStages } from '../hooks/useStages';
import { fmtDate } from '../utils/format';
import AddressList from './AddressList';

// Paramètres → Règles (v5.2): WHEN · IF · THEN, in order (utils/ruleEngine.js)
// v12 (ROADMAP 2.5): nested groups of conditions, SINON, new triggers, runs per ticket, versions, simulation
const INPUT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const TRIGGERS = [['created', 'Un ticket est ouvert'], ['member_reply', 'Le demandeur écrit'], ['staff_reply', 'Le staff répond'], ['stage', 'Le statut change'], ['priority', 'La priorité change'],
  ['tag_added', 'Un tag est ajouté'], ['tag_removed', 'Un tag est retiré'], ['assigned', 'Quelqu\'un est attribué'], ['unassigned', 'Quelqu\'un n\'est plus attribué'], ['sla_warning', 'Une échéance SLA approche'],
  ['time', 'Le temps passe'], ['webhook', 'Appel du webhook entrant']];
// Each of these is a moment of its own: not combined with another trigger
const ALONE = ['time', 'webhook'];
const BASES = [['created', 'l\'ouverture'], ['stage', 'le dernier changement de statut'], ['last_member', 'le dernier message du demandeur'], ['last_staff', 'la dernière réponse du staff'],
  ['last_activity', 'la dernière activité'], ['last_message', 'le dernier message'], ['tto_due', 'l\'échéance de prise en charge'], ['ttr_due', 'l\'échéance de résolution']];
const FIELDS = [['channel', 'Canal'], ['address', 'Adresse de réception'], ['type', 'Type'], ['subject', 'Sujet'], ['text', 'Mots dans le message'], ['requester', 'Demandeur'],
  ['priority', 'Priorité'], ['stage', 'Statut'], ['tag', 'Tag'], ['hours', 'Horaires'], ['language', 'Langue du demandeur'], ['organization', 'Organisation'], ['customField', 'Champ personnalisé'], ['assigned', 'Attribué'], ['resolved', 'Résolu'],
  ['assignee', 'Personne attribuée'], ['eventTag', 'Tag ajouté ou retiré'], ['slaObjective', 'Objectif SLA qui approche']];
const ACTIONS = [['priority', 'Priorité'], ['urgency', 'Urgence'], ['impact', 'Impact'], ['type', 'Type'], ['subject', 'Sujet'], ['team', 'Équipe'], ['assign', 'Attribuer à'],
  ['tagAdd', 'Ajouter le tag'], ['tagRemove', 'Retirer le tag'], ['stage', 'Statut'], ['grade', 'Restreindre au grade'], ['follower', 'Observateur'], ['notify', 'Prévenir'],
  ['reply', 'Réponse automatique'], ['note', 'Note interne'], ['tasks', 'Modèle de tâches'], ['sla', 'Objectif SLA'], ['skill', 'Compétence demandée'], ['escalate', 'Escalader au niveau supérieur'], ['channelPost', 'Message dans un salon Discord'], ['sideMail', 'E-mail à un tiers'], ['webhook', 'Webhook'], ['close', 'Fermer le ticket']];
const CHOICES = {
  channel: [['discord', 'Discord'], ['email', 'E-mail'], ['web', 'Web'], ['whatsapp', 'WhatsApp'], ['telegram', 'Telegram'], ['sms', 'SMS'], ['phone', 'Téléphone']], type: [['incident', 'Incident'], ['request', 'Demande']],
  priority: [['low', 'Basse'], ['normal', 'Normale'], ['urgent', 'Urgente']], hours: [['open', 'Support ouvert'], ['closed', 'Support fermé']],
  assigned: [['yes', 'Oui'], ['no', 'Non']], resolved: [['yes', 'Oui'], ['no', 'Non']],
  slaObjective: [['tto', 'Prise en charge'], ['ttr', 'Résolution'], ['nrt', 'Prochaine réponse']],
  language: [['fr', 'Français'], ['en', 'English'], ['es', 'Español'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português']],
};
const FREE = { customField: 'valeur, autre valeur', text: 'remboursement, carte refusée', requester: '@client.fr, Paul', address: 'support@exemple.fr' };

function Chips({ options, value, onChange, single = false, label }) {
  return (
    <span className="inline-flex flex-wrap gap-1" role="group" aria-label={label}>
      {options.map(([v, l]) => {
        const on = value.map(String).includes(String(v));
        return <button key={v} type="button" aria-pressed={on} onClick={() => onChange(single ? [v] : on ? value.filter(x => String(x) !== String(v)) : [...value, v])}
          className={`px-2 py-0.5 rounded-md text-[11px] border ${on ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{l}</button>;
      })}
    </span>
  );
}

function ConditionRow({ c, ctx, onChange, onRemove }) {
  const opts = CHOICES[c.field] || (c.field === 'stage' ? ctx.stages.map(s => [s.key, s.label]) : ['tag', 'eventTag'].includes(c.field) ? ctx.tags.map(t => [t.id, t.name]) : c.field === 'assignee' ? ctx.staff.map(s => [s.user_id, s.username]) : c.field === 'organization' ? (ctx.orgs || []).map(o => [o.id, o.name]) : c.field === 'subject' ? ctx.subjects.map(s => [s, s]) : null);
  return (
    <div className="flex flex-wrap items-center gap-2 bg-overlay/2.5 rounded-lg px-2 py-1.5">
      <select value={c.field} onChange={e => onChange({ field: e.target.value, not: false, values: [] })} aria-label="Champ de la condition" className={INPUT}>
        {FIELDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {c.field === 'customField' && (
        <select value={c.fieldId ?? ''} onChange={e => onChange({ ...c, fieldId: e.target.value ? Number(e.target.value) : '' })} aria-label="Champ personnalisé" className={INPUT}>
          <option value="">—</option>{(ctx.fields || []).map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      )}
      <select value={c.not ? 'not' : 'is'} onChange={e => onChange({ ...c, not: e.target.value === 'not' })} aria-label="Sens de la condition" className={INPUT}>
        <option value="is">{c.field === 'text' ? 'contient' : 'est'}</option><option value="not">{c.field === 'text' ? 'ne contient pas' : 'n\'est pas'}</option>
      </select>
      {opts ? <Chips options={opts} value={c.values} onChange={v => onChange({ ...c, values: v })} single={['hours', 'assigned', 'resolved'].includes(c.field)} label="Valeurs" />
        : <input value={c.field === 'text' ? (c.values[0] || '') : c.values.join(', ')} placeholder={FREE[c.field]} aria-label="Valeurs (séparées par des virgules)"
          onChange={e => onChange({ ...c, values: c.field === 'text' ? [e.target.value] : e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} className={`${INPUT} flex-1 min-w-48`} />}
      <button type="button" onClick={onRemove} aria-label="Retirer la condition" className="ml-auto p-1 text-ink-3 hover:text-red-400"><Trash2 size={12} /></button>
    </div>
  );
}

function ActionRow({ a, ctx, onChange, onRemove }) {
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
        <textarea value={v.text || ''} onChange={e => set({ ...v, text: e.target.value })} maxLength={1500} rows={2} aria-label="Texte du message" placeholder="Ticket #{id} ({subject}) pour {requester}, attribué à {assignee}" className={`${INPUT} flex-1 min-w-60`} />
      </>);
      break;
    }
    case 'sideMail': {
      const v = a.value && typeof a.value === 'object' ? a.value : { address: '', copies: [], subject: '', text: '' };
      input = (<div className="flex-1 min-w-60 grid gap-1.5 sm:grid-cols-2">
        <input type="email" value={v.address || ''} onChange={e => set({ ...v, address: e.target.value })} maxLength={254} placeholder="sav@fournisseur.fr" aria-label="Adresse du tiers" className={INPUT} />
        <AddressList value={v.copies} onChange={copies => set({ ...v, copies })} label="Autres destinataires" placeholder="Autres destinataires, séparés par des virgules" className={INPUT} />
        <input value={v.subject || ''} onChange={e => set({ ...v, subject: e.target.value })} maxLength={150} aria-label="Objet de l'e-mail" placeholder="Ticket #{id} : {subject}" className={`${INPUT} sm:col-span-2`} />
        <textarea value={v.text || ''} onChange={e => set({ ...v, text: e.target.value })} maxLength={2000} rows={3} aria-label="Texte du message" placeholder="Bonjour, pouvez-vous regarder la demande #{id} ?" className={`${INPUT} sm:col-span-2`} />
        <span className="sm:col-span-2 text-[11px] text-ink-3">Le demandeur ne voit pas cet e-mail ; les réponses arrivent dans l'onglet Tiers du ticket.</span>
      </div>);
      break;
    }
    case 'follower': case 'notify': input = <Chips options={ctx.staff.map(s => [s.user_id, s.username])} value={Array.isArray(a.value) ? a.value : []} onChange={set} label="Personnes" />; break;
    case 'reply': case 'note': input = <textarea value={a.value || ''} onChange={e => set(e.target.value)} maxLength={2000} rows={2} aria-label="Texte" placeholder={a.type === 'reply' ? 'Bonjour, nous avons bien reçu ta demande…' : 'À traiter avant midi'} className={`${INPUT} flex-1 min-w-60`} />; break;
    default: input = null;
  }
  return (
    <div className="flex flex-wrap items-center gap-2 bg-overlay/2.5 rounded-lg px-2 py-1.5">
      <select value={a.type} onChange={e => onChange({ type: e.target.value, value: ['webhook', 'close'].includes(e.target.value) ? true : e.target.value === 'escalate' ? 1 : ['follower', 'notify'].includes(e.target.value) ? [] : e.target.value === 'channelPost' ? { channelId: '', text: '' } : e.target.value === 'sideMail' ? { address: '', copies: [], subject: '', text: '' } : '' })} aria-label="Action" className={INPUT}>
        {ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {input}
      <button type="button" onClick={onRemove} aria-label="Retirer l'action" className="ml-auto p-1 text-ink-3 hover:text-red-400"><Trash2 size={12} /></button>
    </div>
  );
}

const TIMER = { basis: 'last_staff', minutes: 2880, direction: 'after', businessHours: true };
function TimerFields({ timer, onChange }) {
  const set = (k, v) => onChange({ ...timer, [k]: v });
  const due = ['tto_due', 'ttr_due'].includes(timer.basis);
  const h = Math.floor(timer.minutes / 60), m = timer.minutes % 60;
  const setDur = (hh, mm) => set('minutes', Math.max(1, (parseInt(hh) || 0) * 60 + (parseInt(mm) || 0)));
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2 bg-overlay/2.5 rounded-lg px-2 py-1.5">
      <input type="number" min={0} max={8760} value={h} onChange={e => setDur(e.target.value, m)} aria-label="Délai : heures" className={`${INPUT} w-16`} /> h
      <input type="number" min={0} max={59} value={m} onChange={e => setDur(h, e.target.value)} aria-label="Délai : minutes" className={`${INPUT} w-14`} /> min
      <select value={due ? timer.direction : 'after'} onChange={e => set('direction', e.target.value)} disabled={!due} aria-label="Avant ou après" className={INPUT}>
        <option value="after">après</option><option value="before">avant</option>
      </select>
      <select value={timer.basis} onChange={e => onChange({ ...timer, basis: e.target.value, direction: ['tto_due', 'ttr_due'].includes(e.target.value) ? timer.direction : 'after' })} aria-label="Point de départ" className={INPUT}>
        {BASES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <label className="inline-flex items-center gap-1"><input type="checkbox" checked={timer.businessHours} onChange={e => set('businessHours', e.target.checked)} className="accent-primary" />en heures ouvrées</label>
      <span className="w-full text-[11px] text-ink-4">Vérifié toutes les 5 minutes ; une fois par ticket, puis à nouveau si le point de départ change (nouvelle réponse, nouveau statut).</span>
    </div>
  );
}

// Numbers stay numbers for the server (ids, levels)
const NUMERIC = ['urgency', 'impact', 'team', 'tagAdd', 'tagRemove', 'grade', 'tasks', 'sla', 'skill'];
const numeric = list => list.map(a => (NUMERIC.includes(a.type) && a.value !== '' ? { ...a, value: Number(a.value) } : a));
const isGroup = c => !c.field && Array.isArray(c.conditions);
const leaves = list => list.reduce((n, c) => n + (isGroup(c) ? leaves(c.conditions) : 1), 0);
const groups = list => list.reduce((n, c) => n + (isGroup(c) ? 1 + groups(c.conditions) : 0), 0);
const bodyOf = r => ({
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

function ActionList({ list, ctx, onChange, empty }) {
  return (
    <>
      {list.map((a, i) => <ActionRow key={i} a={a} ctx={ctx} onChange={v => onChange(list.map((x, j) => (j === i ? v : x)))} onRemove={() => onChange(list.filter((_, j) => j !== i))} />)}
      {!list.length && empty && <p className="text-[11px] text-ink-4">{empty}</p>}
      {list.length < 20 && <button type="button" onClick={() => onChange([...list, { type: 'priority', value: '' }])} className="text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={11} /> Ajouter une action</button>}
    </>
  );
}

// The result of a test: each condition (and group), held or not
function TestTree({ results, depth = 0 }) {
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
function Versions({ rule, busy, onRestore }) {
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
            : <button type="button" disabled={busy} onClick={() => window.confirm('Revenir à cette version de la règle ?') && onRestore(v.id)} className="ml-auto px-2 py-0.5 rounded-md border border-overlay/8 text-ink-2 hover:text-ink-1">Restaurer</button>}
        </li>
      ))}
    </ul>
  );
}

function RuleForm({ initial, ctx, busy, onSave, onDelete, onMove, onRestore, onSecret }) {
  const [r, setR] = useState({ elseActions: [], maxRuns: null, ...initial });
  const [ticketId, setTicketId] = useState('');
  const [test, setTest] = useState(null);
  const [sim, setSim] = useState(null);
  const [simBusy, setSimBusy] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const set = (k, v) => setR(x => ({ ...x, [k]: v }));
  const runTest = async () => {
    try { setTest((await api.post('/rules/test', { ticketId: Number(ticketId), rule: bodyOf(r) })).data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const runSim = async () => {
    setSimBusy(true);
    try { setSim((await api.post('/rules/simulate', { rule: bodyOf(r), limit: 50 })).data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setSimBusy(false);
  };
  const full = { leaves: leaves(r.conditions) >= 20, groups: groups(r.conditions) >= 10 };
  const hasActions = r.actions.length || (r.conditions.length && (r.elseActions || []).length);
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={r.name} onChange={e => set('name', e.target.value)} maxLength={80} placeholder="Clients VIP" aria-label="Nom de la règle" className={`${INPUT} flex-1 min-w-48`} />
        <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={r.active} onChange={e => set('active', e.target.checked)} className="accent-primary" />Active</label>
        {onMove && <><button type="button" onClick={() => onMove(-1)} aria-label="Monter" className="p-1 text-ink-3 hover:text-ink-1"><ArrowUp size={12} /></button><button type="button" onClick={() => onMove(1)} aria-label="Descendre" className="p-1 text-ink-3 hover:text-ink-1"><ArrowDown size={12} /></button></>}
      </div>
      {initial.stats && <p className="text-[11px] text-ink-3">{initial.stats.runs ? `Appliquée ${initial.stats.runs} fois sur ${initial.stats.tickets} ticket(s), la dernière le ${fmt(initial.stats.lastRunAt)}` : 'Pas encore appliquée'}</p>}
      <div className="space-y-1"><p className="text-[11px] font-semibold text-ink-3">Quand</p>
        {/* « Le temps passe » and the incoming webhook are triggers of their own */}
        <Chips options={TRIGGERS} value={r.triggers} label="Déclencheurs"
          onChange={v => { const added = v.find(x => !r.triggers.includes(x)); set('triggers', ALONE.includes(added) ? [added] : v.filter(x => !ALONE.includes(x))); }} />
        {r.triggers.includes('time') && <TimerFields timer={r.timer || TIMER} onChange={v => set('timer', v)} />}
        {r.triggers.includes('sla_warning') && <p className="text-[11px] text-ink-4">Dans le dernier quart du temps d'un objectif (prise en charge, résolution, prochaine réponse), une fois par échéance. Vérifié toutes les 5 minutes.</p>}
        {r.triggers.includes('webhook') && (
          <div className="text-[11px] text-ink-3 bg-overlay/2.5 rounded-lg px-2 py-1.5 space-y-1">
            {initial.hookUrl ? (<>
              <p className="flex flex-wrap items-center gap-1.5">Adresse :
                <code className="font-mono text-ink-2 break-all">{absolute(initial.hookUrl)}</code>
                <button type="button" onClick={() => navigator.clipboard?.writeText(absolute(initial.hookUrl)).then(() => toast.success('Copié'))} aria-label="Copier l'adresse du webhook entrant" className="p-1 text-ink-3 hover:text-ink-1"><Copy size={11} /></button>
                <button type="button" disabled={busy} onClick={() => window.confirm('Créer une nouvelle adresse ? L\'ancienne ne fonctionnera plus.') && onSecret()} className="px-2 py-0.5 rounded-md border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1"><RefreshCw size={11} /> Nouvelle adresse</button>
              </p>
              <p>{'POST en JSON : { "ticket": 123, "message": "texte facultatif" }. La règle s\'applique à ce ticket s\'il est ouvert ; le message sert aux conditions « Mots dans le message ».'}</p>
            </>) : <p>L'adresse du webhook apparaît une fois la règle enregistrée.</p>}
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-ink-3 flex items-center gap-2">Si
          <select value={r.match} onChange={e => set('match', e.target.value)} aria-label="Toutes ou au moins une condition" className={`${INPUT} font-normal`}>
            <option value="all">toutes les conditions</option><option value="any">au moins une condition</option>
          </select>
          {!r.conditions.length && <span className="font-normal text-ink-4">(sans condition : tous les tickets)</span>}
        </p>
        <ConditionList list={r.conditions} ctx={ctx} depth={1} full={full} onChange={v => set('conditions', v)} />
      </div>
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-ink-3">Alors</p>
        <ActionList list={r.actions} ctx={ctx} onChange={v => set('actions', v)} empty={r.conditions.length ? 'Rien (seulement « Sinon »)' : null} />
      </div>
      {r.conditions.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-ink-3">Sinon <span className="font-normal text-ink-4">(quand les conditions ne sont pas remplies)</span></p>
          <ActionList list={r.elseActions || []} ctx={ctx} onChange={v => set('elseActions', v)} empty="Rien" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={r.stop} onChange={e => set('stop', e.target.checked)} className="accent-primary" />Arrêter après cette règle (les suivantes ne s'appliquent pas)</label>
        <label className="flex items-center gap-1.5 text-xs text-ink-2">Au plus
          <input type="number" min={1} max={1000} value={r.maxRuns ?? ''} onChange={e => set('maxRuns', e.target.value ? Number(e.target.value) : null)} placeholder="∞" aria-label="Nombre maximal d'exécutions par ticket" className={`${INPUT} w-20`} />
          fois par ticket (vide : sans limite)</label>
      </div>
      <p className="text-[11px] text-ink-4">Une règle ne s'applique pas plus de 20 fois en une heure au même ticket (protection contre les boucles).</p>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => onSave(bodyOf(r))} disabled={busy || !r.name.trim() || !r.triggers.length || !hasActions} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">
          {busy && <Loader2 size={12} className="animate-spin" />}{initial.id ? 'Enregistrer' : 'Créer la règle'}
        </button>
        {onDelete && <button onClick={onDelete} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs text-ink-3 hover:text-red-400 border border-overlay/8 inline-flex items-center gap-1.5"><Trash2 size={12} /> Supprimer</button>}
        {initial.id && <button type="button" onClick={() => setShowVersions(v => !v)} aria-expanded={showVersions} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><History size={12} /> Versions</button>}
        <button type="button" onClick={runSim} disabled={simBusy || !hasActions} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5 disabled:opacity-50">{simBusy ? <Loader2 size={12} className="animate-spin" /> : <ListChecks size={12} />} Simuler sur les 50 derniers tickets</button>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <input type="number" min={1} value={ticketId} onChange={e => setTicketId(e.target.value)} placeholder="N° de ticket" aria-label="Ticket sur lequel tester" className={`${INPUT} w-28`} />
          <button type="button" onClick={runTest} disabled={!ticketId} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5 disabled:opacity-50"><FlaskConical size={12} /> Tester</button>
        </span>
      </div>
      {showVersions && initial.id && <Versions rule={initial} busy={busy} onRestore={onRestore} />}
      {sim && (
        <div className="text-xs rounded-lg border border-overlay/8 p-2 space-y-1" role="status">
          <p className="text-ink-2 font-semibold">{`Sur les ${sim.total} derniers tickets : « Alors » pour ${sim.then}, « Sinon » pour ${sim.else}, rien pour ${sim.none}.`}</p>
          <p className="text-[11px] text-ink-4">Sans message ni événement : les conditions sur les mots du message, le tag ajouté ou l'objectif SLA ne sont pas remplies ici. Rien n'est modifié.</p>
          {sim.samples.map(t => <p key={t.id} className="text-ink-3 flex flex-wrap gap-1.5"><a href={`/tickets/${t.id}`} className="text-primary-light hover:underline">{`#${t.id}`}</a>{t.subject && <span>{t.subject}</span>}<span aria-hidden="true">·</span><span>{t.branch === 'then' ? 'Alors' : 'Sinon'}</span></p>)}
        </div>
      )}
      {test && (
        <div className="text-xs rounded-lg border border-overlay/8 p-2 space-y-1" role="status">
          <p className={test.matched ? 'text-emerald-300 font-semibold' : 'text-ink-3 font-semibold'}>{test.matched ? 'La règle s\'appliquerait :' : test.actions.length ? 'Les conditions ne sont pas remplies : « Sinon » s\'appliquerait :' : 'La règle ne s\'appliquerait pas.'}</p>
          <TestTree results={test.conditions} />
          {test.actions.map((a, i) => <p key={`a${i}`} className="text-ink-2">→ {a}</p>)}
        </div>
      )}
    </div>
  );
}

const NEW = { name: '', triggers: ['created'], match: 'all', conditions: [], actions: [{ type: 'priority', value: 'urgent' }], stop: false, active: true };

export default function RulesEditor() {
  const [list, setList] = useState(null);
  const [ctx, setCtx] = useState({ subjects: [], tags: [], teams: [], staff: [], grades: [], stages: [] });
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [key, setKey] = useState(0);
  const { stages } = useStages();
  useEffect(() => {
    api.get('/rules').then(r => setList(r.data)).catch(() => setList(false));
    Promise.all([api.get('/teams/options'), api.get('/teams'), api.get('/tickets/staff'), api.get('/grades'), api.get('/organizations'), api.get('/task-templates'), api.get('/fields'), api.get('/sla-policies'), api.get('/skills')].map(p => p.catch(() => ({ data: null }))))
      .then(([o, t, s, g, org, tt, fl, sp, sk]) => setCtx(c => ({ ...c, skills: sk.data?.skills || [], taskTemplates: tt.data?.templates || [], fields: Array.isArray(fl.data) ? fl.data : [], slaPolicies: sp.data?.policies || [], subjects: o.data?.subjects || [], tags: o.data?.tags || [], teams: t.data || [], staff: s.data || [], grades: Array.isArray(g.data) ? g.data : [], orgs: Array.isArray(org.data) ? org.data : [] })));
  }, []);
  const full = { ...ctx, stages: stages || [] };
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (list === false) return <p className="text-xs text-ink-4">Réservé aux fondateurs et à la permission « Gérer les règles automatiques ».</p>;
  const run = async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); setList(l => ({ ...l, ...r.data })); toast.success(ok); setAdding(false); setKey(k => k + 1); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const rules = list.rules || [];
  const move = (i, d) => { const ids = rules.map(r => r.id); const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; run(() => api.put('/rules/order', { ids }), 'Ordre enregistré'); };
  return (
    <div className="space-y-4 max-w-4xl">
      <p className="text-sm text-ink-3 inline-flex items-start gap-2"><Workflow size={16} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
        Quand quelque chose arrive à un ticket, si ses conditions sont remplies, la règle agit. Les règles passent dans l'ordre de la liste ; chacune est notée au journal du ticket. Une modification faite par une règle ne relance pas les règles ; 50 actions au plus par événement. Les conditions se regroupent (« toutes » ou « au moins une »), et « Sinon » agit quand elles ne sont pas remplies.
      </p>
      {list.simple > 0 && <p className="text-xs text-ink-4">{`Plus ${list.simple} règle(s) simple(s) par sujet ou mots-clés (Réglages → Sujets et priorités), appliquées à l'ouverture avant celles-ci.`}</p>}
      {rules.map((r, i) => (
        <RuleForm key={`${r.id}-${key}`} initial={r} ctx={full} busy={busy} onMove={rules.length > 1 ? d => move(i, d) : null}
          onSave={b => run(() => api.put(`/rules/${r.id}`, b), 'Règle enregistrée')}
          onRestore={v => run(() => api.post(`/rules/${r.id}/versions/${v}/restore`), 'Version restaurée')}
          onSecret={() => run(() => api.post(`/rules/${r.id}/hook-secret`), 'Nouvelle adresse créée')}
          onDelete={() => window.confirm(`Supprimer la règle « ${r.name} » ?`) && run(() => api.delete(`/rules/${r.id}`), 'Règle supprimée')} />
      ))}
      {adding ? <RuleForm key={`new-${key}`} initial={NEW} ctx={full} busy={busy} onSave={b => run(() => api.post('/rules', b), 'Règle créée')} onDelete={() => setAdding(false)} />
        : <button onClick={() => setAdding(true)} className="px-3 py-2 rounded-lg text-xs font-semibold border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><Plus size={13} /> Nouvelle règle</button>}
    </div>
  );
}
