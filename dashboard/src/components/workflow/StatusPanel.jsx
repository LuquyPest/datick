import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUp, Loader2, Plus, Trash2 } from 'lucide-react';
import { STAGE_CLS, STAGE_COLOR_NAMES } from '../../hooks/useStages';
import { BASES } from '../rules/RuleForm';
import { duration } from '../rules/RulePhrase';

// v18.4: one status, everything about it in one place: its name, its time limit, what happens when it
// lasts too long (the « time » rules held to this status) and the changes allowed from and to it.
// The status is saved at once (founders); the transitions follow the draft of the page.
export const KINDS = [['open', 'Ouvert'], ['waiting', 'En attente'], ['in_progress', 'En cours']];
export const EMPTY_STATUS = { label: '', color: 'violet', kind: 'in_progress', categoryId: '', slaHours: 0 };
export const valuesOf = s => ({ label: s.label, color: s.color, kind: s.kind, categoryId: s.categoryId || '', slaHours: s.slaHours || 0 });
// Rules « when time passes » that ask for this status, as written now (the draft before the published one)
export const escalationsOf = (rules, key) => rules.map(r => ({ ...r, ...(r.draft || {}), id: r.id, active: r.active }))
  .filter(r => (r.triggers || []).includes('time') && r.timer && (r.conditions || []).some(c => c.field === 'stage' && !c.not && (c.values || []).includes(key)));

const field = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-sm focus:outline-hidden focus:border-primary';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5 disabled:opacity-50';
const line = 'w-full text-left rounded-lg border border-overlay/6 px-2.5 py-2 text-xs flex flex-wrap items-center gap-x-1.5 gap-y-0.5 hover:border-primary/40';

export const StatusName = ({ s }) => <span translate={s.builtin ? undefined : 'no'} className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${(STAGE_CLS[s.color] || STAGE_CLS.slate).badge}`}>{s.label}</span>;

function Block({ title, children }) {
  return <section className="space-y-2 border-t border-overlay/6 pt-3"><h3 className="text-xs font-semibold text-ink-1">{title}</h3>{children}</section>;
}

export default function StatusPanel({ status, value, onChange, changed, editable, discord, categories, busy, onSave, onRemove, onMove, first, last, rules, rows, nameOf, enabled, onOpen, onAdd }) {
  const isNew = !status, custom = isNew || !status.builtin;
  const key = status?.key;
  const set = (k, v) => onChange({ ...value, [k]: v });
  const from = rows.filter(r => r.to !== key && (r.from === key || r.from === '*')), to = rows.filter(r => r.to === key);
  const escalations = rules && key ? escalationsOf(rules, key) : [];
  const transition = (r, who) => <li key={r.key}><button type="button" onClick={() => onOpen(r.key)} className={line}>{who}<ArrowRight size={12} aria-hidden="true" className="ml-auto text-ink-4" /></button></li>;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-ink-1 flex-1">{isNew ? 'Nouveau statut' : <StatusName s={status} />}</h2>
        {editable && !isNew && custom && <>
          <button type="button" onClick={() => onMove(-1)} disabled={busy || first} aria-label={`Monter ${status.label}`} className={`${btn} px-2`}><ArrowUp size={12} aria-hidden="true" /></button>
          <button type="button" onClick={() => onMove(1)} disabled={busy || last} aria-label={`Descendre ${status.label}`} className={`${btn} px-2`}><ArrowDown size={12} aria-hidden="true" /></button>
          <button type="button" onClick={onRemove} disabled={busy} aria-label={`Supprimer ${status.label}`} className={`${btn} px-2 hover:text-red-400`}><Trash2 size={12} aria-hidden="true" /></button>
        </>}
      </div>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(); }}>
        {custom ? (
          <fieldset disabled={!editable || busy} className="space-y-3">
            <legend className="sr-only">Le statut</legend>
            <label className="block space-y-1 text-xs text-ink-3"><span className="block">Nom du statut</span><input value={value.label} onChange={e => set('label', e.target.value)} maxLength={40} placeholder="Attente fournisseur" className={field} /></label>
            <label className="block space-y-1 text-xs text-ink-3"><span className="block">Couleur</span>
              <select value={value.color} onChange={e => set('color', e.target.value)} className={`${field} ${(STAGE_CLS[value.color] || STAGE_CLS.slate).text}`}>{Object.entries(STAGE_COLOR_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            <label className="block space-y-1 text-xs text-ink-3"><span className="block">Vu par le demandeur comme</span>
              <select value={value.kind} onChange={e => set('kind', e.target.value)} className={field}>{KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            {discord && <label className="block space-y-1 text-xs text-ink-3"><span className="block">Catégorie Discord</span>
              <select value={value.categoryId || ''} onChange={e => set('categoryId', e.target.value)} className={field}><option value="">Aucune</option>{categories.map(c => <option key={c.id} value={c.id} translate="no">{c.name}</option>)}</select></label>}
          </fieldset>
        ) : (
          <p className="text-xs text-ink-3"><span>Un statut de base : son nom et sa couleur ne changent pas.</span>{discord && editable && <>{' '}<Link to="/reglages/salons" className="text-primary-light underline">Choisir sa catégorie Discord</Link></>}</p>
        )}
        <label className="block space-y-1 text-xs text-ink-3"><span className="block">Délai dans ce statut (heures, 0 = aucun)</span>
          <input type="number" min={0} max={720} disabled={!editable || busy} value={value.slaHours} onChange={e => set('slaHours', Math.max(0, Math.min(720, parseInt(e.target.value) || 0)))} className={field} /></label>
        <p className="text-xs text-ink-3">Passé ce délai, le ticket est signalé « Hors délai ».</p>
        {editable ? (
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={busy || !changed || (custom && !value.label.trim())} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}{isNew ? 'Ajouter le statut' : 'Enregistrer le statut'}</button>
            <span className="text-xs text-ink-3">Appliqué tout de suite, sans brouillon.</span>
          </div>
        ) : <p className="text-xs text-ink-3">Seuls les fondateurs changent les statuts.</p>}
      </form>
      {!isNew && rules && (
        <Block title="Escalade">
          {escalations.length === 0 ? <p className="text-xs text-ink-3">Rien ne se passe quand un ticket reste trop longtemps dans ce statut.</p> : (
            <ul className="space-y-1.5" aria-label="Escalades du statut">{escalations.map(r => (
              <li key={r.id}><Link to={`/reglages/regles/${r.id}`} className={line}>
                <span translate="no" className="font-medium text-ink-1">{r.name}</span>{!r.active && <span className="text-ink-3">Inactive</span>}
                <span className="basis-full text-ink-3">{duration(r.timer.minutes)} <span>{r.timer.direction === 'before' ? 'avant' : 'après'}</span> <span>{BASES.find(b => b[0] === r.timer.basis)?.[1]}</span></span>
              </Link></li>))}</ul>
          )}
          <Link to={`/reglages/regles/nouvelle?modele=statut&statut=${key}&heures=${status.slaHours || 24}`} className={btn}><Plus size={12} aria-hidden="true" /> Ajouter une escalade</Link>
        </Block>
      )}
      {!isNew && (
        <Block title="Transitions">
          {!enabled && <p className="text-xs text-ink-3">Le workflow n'est pas appliqué : tout changement de statut est permis.</p>}
          <p className="text-xs text-ink-3">Depuis ce statut, un ticket peut passer à :</p>
          {from.length === 0 ? <p className="text-xs text-ink-2">Aucun autre statut</p> : <ul className="space-y-1.5">{from.map(r => transition(r, <><span className="font-medium text-ink-1">{nameOf(r.to)}</span>{r.from === '*' && <span className="text-ink-3">depuis n'importe quel statut</span>}</>))}</ul>}
          <p className="text-xs text-ink-3">Il y arrive depuis :</p>
          {to.length === 0 ? <p className="text-xs text-ink-2">Aucun autre statut</p> : <ul className="space-y-1.5">{to.map(r => transition(r, <span className="font-medium text-ink-1">{nameOf(r.from)}</span>))}</ul>}
          <button type="button" onClick={() => onAdd(key)} className={btn}><Plus size={12} aria-hidden="true" /> Ajouter une transition depuis ce statut</button>
        </Block>
      )}
    </>
  );
}
