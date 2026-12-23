import React, { useId, useRef, useState } from 'react';
import { ChevronDown, Copy, Plus, Trash2, X } from 'lucide-react';
import SortableList, { moved } from '../SortableList';
import { SILENT, rulesOf } from '../../utils/serviceForm';

// The questions of a form, one block each: the services of the catalogue (utils/catalog.js) and, with
// « discord », the opening forms, within what a Discord window can hold (utils/intakeForms.js)
export const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
export const TYPES = [['Réponses', [['text', 'Texte court'], ['textarea', 'Texte long'], ['number', 'Nombre'], ['date', 'Date'], ['email', 'Adresse e-mail'], ['phone', 'Téléphone'], ['checkbox', 'Case à cocher']]],
  ['Choix', [['select', 'Liste'], ['radio', 'Boutons, un seul choix'], ['multi', 'Cases, plusieurs choix'], ['asset', 'Un de ses matériels'], ['person', 'Un de ses collègues']]],
  ['Autres', [['file', 'Fichier'], ['step', 'Nouvelle étape'], ['info', 'Texte d\'explication']]]];
// Types a Discord window does not have, and why: shown in the list of types, where they cannot be picked
export const NOT_ON_DISCORD = { asset: 'Un de ses matériels (inconnu de Discord)', person: 'Un de ses collègues (inconnu de Discord)', step: 'Nouvelle étape (une seule sur Discord)' };
export const DISCORD_MAX = 5;
export const CHOICES = ['select', 'radio', 'multi'];
const OPS = { is: 'est', not: 'n\'est pas', contains: 'contient', gt: 'est plus grand que', lt: 'est plus petit que', filled: 'est rempli', empty: 'est vide' };
// What a condition can test on each kind of field (same list as opsOf in utils/catalog.js)
const opsOf = type => (type === 'checkbox' ? ['is'] : CHOICES.includes(type) ? ['is', 'not', 'filled', 'empty'] : type === 'number' ? ['is', 'not', 'gt', 'lt', 'filled', 'empty']
  : ['file', 'asset', 'person', 'date'].includes(type) ? ['filled', 'empty'] : ['is', 'not', 'contains', 'filled', 'empty']);
const firstRule = b => ({ key: b.key, op: opsOf(b.type)[0], value: b.type === 'checkbox' ? 'oui' : '' });
export const SMALL = 'tap p-1 rounded text-ink-3 hover:text-ink-1 disabled:opacity-30';

export function Conditions({ f, before, onChange, texts = ['Afficher seulement si', 'Afficher sous condition'] }) {
  const rules = rulesOf(f.showIf);
  const put = (list, match = f.showIf?.match || 'all') => onChange(list.length ? { match, rules: list } : null);
  const setRule = (i, v) => put(rules.map((r, j) => (j === i ? { ...r, ...v } : r)));
  return (
    <div className="space-y-1.5 text-xs text-ink-3">
      {rules.length > 0 && <p className="flex flex-wrap items-center gap-1.5"><span>{texts[0]}</span>
        {rules.length > 1 && <select value={f.showIf.match || 'all'} onChange={e => put(rules, e.target.value)} aria-label="Combien de conditions" className={`${INPUT} w-auto!`}><option value="all">toutes sont vraies</option><option value="any">au moins une est vraie</option></select>}</p>}
      {rules.map((r, i) => {
        const target = before.find(b => b.key === r.key), value = v => setRule(i, { value: v });
        return (
          <div key={i} className="flex flex-wrap items-center gap-1.5">
            <select value={r.key} onChange={e => setRule(i, firstRule(before.find(b => b.key === e.target.value)))} aria-label="Champ de la condition" className={`${INPUT} w-auto! max-w-48`}>{before.map(b => <option key={b.key} value={b.key}>{b.label || b.key}</option>)}</select>
            {target?.type !== 'checkbox' && <select value={r.op || 'is'} onChange={e => setRule(i, { op: e.target.value })} aria-label="Condition" className={`${INPUT} w-auto!`}>{opsOf(target?.type).map(o => <option key={o} value={o}>{OPS[o]}</option>)}</select>}
            {target?.type === 'checkbox' ? <select value={r.value} onChange={e => value(e.target.value)} aria-label="Valeur de la condition" className={`${INPUT} w-auto!`}><option value="oui">coché</option><option value="non">non coché</option></select>
              : ['filled', 'empty'].includes(r.op) ? null
                : CHOICES.includes(target?.type) ? <select value={r.value} onChange={e => value(e.target.value)} aria-label="Valeur de la condition" className={`${INPUT} w-auto! max-w-48`}><option value="">—</option>{(target.choices || []).filter(Boolean).map(c => <option key={c} value={c}>{c}</option>)}</select>
                  : <input value={r.value} onChange={e => value(e.target.value)} aria-label="Valeur de la condition" className={`${INPUT} w-32!`} />}
            <button type="button" onClick={() => put(rules.filter((_, j) => j !== i))} aria-label="Retirer la condition" className={SMALL}><X size={12} /></button>
          </div>
        );
      })}
      {rules.length < 5 && before.length > 0 && <button type="button" onClick={() => put([...rules, firstRule(before.at(-1))])} className="tap inline-flex items-center gap-1 text-ink-3 hover:text-ink-1"><Plus size={11} aria-hidden="true" /><span>{rules.length ? 'Ajouter une condition' : texts[1]}</span></button>}
    </div>
  );
}

// What a field still lacks (utils/catalog.js and utils/intakeForms.js refuse it)
export const lacking = f => !f.label.trim() || (CHOICES.includes(f.type) && new Set((f.choices || []).map(c => c.trim()).filter(Boolean)).size < 2);
const nameOfType = t => TYPES.flatMap(g => g[1]).find(([v]) => v === t)?.[1] || t;
export const Labelled = ({ label, className = '', children }) => <label className={`block space-y-1 ${className}`}><span className="block text-xs text-ink-3">{label}</span>{children}</label>;
export const TODO = 'shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-400';

// v19.2: one line per field; the one opened is written under its line
function FieldLine({ f, open, onOpen, panelId, buttonRef }) {
  const rules = rulesOf(f.showIf).length;
  return (
    <button ref={buttonRef} type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={onOpen} className="w-full flex flex-wrap items-center gap-x-2 gap-y-0.5 px-1.5 py-2 text-left rounded-lg hover:bg-overlay/3">
      <span className="flex-1 min-w-32 text-sm text-ink-1 font-medium wrap-anywhere">{f.label.trim() ? <span translate="no">{f.label}</span> : <span>Champ sans libellé</span>}</span>
      <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-3"><span>{nameOfType(f.type)}</span>{f.required && !SILENT.includes(f.type) && <span>Obligatoire</span>}{rules > 0 && <span>Sous condition</span>}{f.fieldId && <span>Recopié sur le ticket</span>}</span>
      {lacking(f) && <span className={TODO}>À compléter</span>}
      <ChevronDown size={14} aria-hidden="true" className={`shrink-0 text-ink-4 ${open ? 'rotate-180' : ''}`} />
    </button>
  );
}

function FieldForm({ f, i, id, before, discord, copies, taken, onChange, onRemove, onCopy }) {
  const length = (k, v) => onChange({ ...f, [k]: v === '' ? null : Math.max(0, parseInt(v) || 0) });
  const set = (k, v) => onChange({ ...f, [k]: v });
  const silent = SILENT.includes(f.type), choices = CHOICES.includes(f.type);
  const start = ['text', 'textarea', 'number', 'email', 'phone'].includes(f.type);
  return (
    <div id={id} role="group" aria-label={`Champ ${i + 1}`} className="space-y-3 px-1.5 pt-1 pb-2">
      <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr]">
        <Labelled label="Libellé du champ"><input value={f.label} onChange={e => set('label', e.target.value)} maxLength={discord ? 45 : 100} placeholder={f.type === 'step' ? 'Ton matériel' : 'Modèle souhaité'} className={INPUT} /></Labelled>
        <Labelled label="Type du champ"><select value={f.type} onChange={e => onChange({ ...f, type: e.target.value, default: '', fieldId: null })} className={INPUT}>{TYPES.map(([g, l]) => <optgroup key={g} label={g}>{l.map(([v, n]) => <option key={v} value={v} disabled={!!discord && !!NOT_ON_DISCORD[v]}>{(discord && NOT_ON_DISCORD[v]) || n}</option>)}</optgroup>)}</select></Labelled>
      </div>
      {f.type === 'person' && <p className="text-xs text-ink-3">Le client verra les noms des autres contacts de son organisation, sans leur adresse.</p>}
      {f.type === 'file' && <p className="text-xs text-ink-3">Suit les règles des pièces jointes de l'espace ; le champ est caché si elles sont désactivées.</p>}
      {choices && <Labelled label="Choix (un par ligne)"><textarea value={(f.choices || []).join('\n')} onChange={e => set('choices', e.target.value.split('\n'))} rows={Math.min(8, Math.max(2, (f.choices || []).length))} placeholder={'Portable\nÉcran'} className={INPUT} /></Labelled>}
      {silent ? <Labelled label="Texte affiché"><textarea value={f.help || ''} onChange={e => set('help', e.target.value)} rows={2} maxLength={1000} className={INPUT} /></Labelled>
        : <Labelled label="Aide du champ"><input value={f.help || ''} onChange={e => set('help', e.target.value)} maxLength={discord ? 100 : 300} placeholder="Aide sous le libellé (facultative)" className={INPUT} /></Labelled>}
      <div className="grid gap-3 sm:grid-cols-2 empty:hidden">
        {start && discord && <Labelled label="Exemple dans la case"><input value={f.placeholder || ''} onChange={e => set('placeholder', e.target.value)} maxLength={100} className={INPUT} /></Labelled>}
        {start && !discord && <Labelled label="Valeur de départ"><input value={f.default || ''} onChange={e => set('default', e.target.value)} maxLength={200} className={INPUT} /></Labelled>}
        {!discord && ['select', 'radio'].includes(f.type) && <Labelled label="Valeur de départ"><select value={f.default || ''} onChange={e => set('default', e.target.value)} className={INPUT}><option value="">Aucun choix au départ</option>{(f.choices || []).filter(Boolean).map(c => <option key={c} value={c}>{c}</option>)}</select></Labelled>}
        {!discord && copies?.length > 0 && COPIED.includes(f.type) && <Labelled label="Recopier la réponse dans un champ personnalisé"><select value={f.fieldId || ''} onChange={e => set('fieldId', e.target.value ? Number(e.target.value) : null)} className={INPUT}><option value="">Non, seulement dans la demande</option>{copies.map(c => <option key={c.id} value={c.id} disabled={taken.includes(c.id) && c.id !== f.fieldId}>{c.label}</option>)}</select></Labelled>}
      </div>
      {discord && ['text', 'textarea'].includes(f.type) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
          <span>Longueur</span>
          <input type="number" min={0} max={4000} value={f.min_length ?? ''} onChange={e => length('min_length', e.target.value)} placeholder="min." aria-label="Longueur minimale" className={`${INPUT} w-20!`} />
          <input type="number" min={1} max={4000} value={f.max_length ?? ''} onChange={e => length('max_length', e.target.value)} placeholder="max." aria-label="Longueur maximale" className={`${INPUT} w-20!`} />
          <span>caractères</span>
        </div>
      )}
      {!discord && <Conditions f={f} before={before.filter(b => !SILENT.includes(b.type))} onChange={v => set('showIf', v)} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {!silent && <label className="inline-flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={!!f.required} onChange={e => set('required', e.target.checked)} className="accent-primary" />Obligatoire</label>}
        <span className="ml-auto flex flex-wrap gap-3">
          {onCopy && <button type="button" onClick={onCopy} className="tap inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink-1"><Copy size={12} aria-hidden="true" />Dupliquer</button>}
          <button type="button" onClick={onRemove} className="tap inline-flex items-center gap-1 text-xs text-ink-3 hover:text-red-400"><Trash2 size={12} aria-hidden="true" />Retirer le champ</button>
        </span>
      </div>
    </div>
  );
}

// A condition may only look at a field placed before: what a move or a removal breaks is taken away
export function tidy(fields) {
  return fields.map((f, i) => {
    const rules = rulesOf(f.showIf), kept = rules.filter(r => fields.slice(0, i).some(b => b.key === r.key && !SILENT.includes(b.type) && opsOf(b.type).includes(r.op || 'is')));
    return kept.length === rules.length ? f : { ...f, showIf: kept.length ? { match: f.showIf.match || 'all', rules: kept } : null };
  });
}

const COPIED = ['text', 'textarea', 'number', 'select', 'checkbox', 'date', 'radio', 'multi', 'email', 'phone']; // utils/catalog.js
const newField = (over = {}) => ({ label: '', type: 'text', required: false, choices: [], showIf: null, ...over, key: `f${Date.now().toString(36).slice(-6)}` });

// copies: the custom fields of the tickets an answer can also fill (services only)
export default function FormFields({ fields, onChange, max = 60, discord = false, copies = null }) {
  const [open, setOpen] = useState(() => (fields.find(lacking) || (discord && fields[0]) || {}).key || null);
  const lines = useRef(new Map()), add = useRef(null), id = useId();
  const setFields = l => onChange(tidy(l));
  const insert = (at, f) => { setFields([...fields.slice(0, at), f, ...fields.slice(at)]); setOpen(f.key); requestAnimationFrame(() => document.getElementById(`${id}${f.key}`)?.querySelector('input')?.focus()); };
  const remove = i => { setFields(fields.filter((_, j) => j !== i)); setOpen(null); requestAnimationFrame(() => (lines.current.get(fields[i + 1]?.key || fields[i - 1]?.key) || add.current)?.focus()); };
  return (
    <div className="space-y-2">
      {fields.length > 0 && <SortableList items={fields} keyOf={f => f.key} nameOf={(f, i) => f.label || `Champ ${i + 1}`} onMove={(a, b) => setFields(moved(fields, a, b))} label="Champs du formulaire">
        {(f, i) => (<>
          <FieldLine f={f} open={open === f.key} panelId={`${id}${f.key}`} buttonRef={el => { if (el) lines.current.set(f.key, el); else lines.current.delete(f.key); }} onOpen={() => setOpen(open === f.key ? null : f.key)} />
          {open === f.key && <FieldForm f={f} i={i} id={`${id}${f.key}`} before={fields.slice(0, i)} discord={discord} copies={copies} taken={fields.map(x => x.fieldId).filter(Boolean)} onChange={v => setFields(fields.map((x, j) => (j === i ? v : x)))} onRemove={() => remove(i)}
            onCopy={fields.length < max ? () => insert(i + 1, newField({ ...f, fieldId: null })) : null} />}
        </>)}
      </SortableList>}
      {fields.length < max && <button ref={add} type="button" onClick={() => insert(fields.length, newField())} className="tap text-xs text-ink-2 hover:text-ink-1 inline-flex items-center gap-1 rounded-lg border border-dashed border-overlay/15 px-3 py-2"><Plus size={12} aria-hidden="true" />Ajouter un champ</button>}
    </div>
  );
}
