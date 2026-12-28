import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Loader2, Plus, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import EditorPage from '../components/EditorPage';
import { INPUT } from '../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { inDays } from '../utils/assets';
import { confirmToast } from '../utils/confirmToast';
import { fmtDay } from '../utils/format';

// A type of custom objects (v13), on its own page since v22.4 (/reglages/objets/<number> or « nouveau »): written on
// the left, the record it makes on the right
const FIELD_TYPES = { text: 'Texte', longtext: 'Texte long', number: 'Nombre', date: 'Date', checkbox: 'Case à cocher', choice: 'Choix', link: 'Lien', object: 'Autre objet' };
const BLANK = { name: '', plural: '', icon: '', fields: [], gradeIds: [] }, HERE = '/reglages/objets';
const optionsOf = f => String(f.optionsText || '').split(',').map(x => x.trim()).filter(Boolean);
let fresh = 0; // a key for each new line: it keeps its place when it moves
const opened = type => ({ ...type, fields: type.fields.map(f => ({ ...f, id: f.key, optionsText: (f.options || []).join(', ') })) });
const bodyOf = t => ({ name: t.name, plural: t.plural, icon: t.icon, gradeIds: t.gradeIds, fields: t.fields.map(({ optionsText, id: _id, watch, ...f }) => ({ ...f, options: f.type === 'choice' ? optionsText : undefined, target: f.type === 'object' ? f.target || 'self' : undefined, watch: f.type === 'date' ? watch : undefined })) });

// The record of such an object, as its page shows it
function Preview({ t, types }) {
  const value = f => ({ number: '12', date: fmtDay(inDays(20)), link: 'https://…', choice: optionsOf(f)[0], object: types.find(x => x.id === f.target)?.name || t.name })[f.type] || '…';
  const watched = t.fields.filter(f => f.type === 'date' && Number.isInteger(f.watch)), must = t.fields.filter(f => f.required && f.type !== 'checkbox');
  return (
    <div className="space-y-3 rounded-2xl border border-overlay/6 bg-surface-card p-4 text-xs">
      <div className="flex items-center gap-3"><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-lg">{t.icon || '📦'}</span><div className="min-w-0"><p className="text-sm font-semibold text-ink-1"><span translate="no" className="wrap-anywhere">{t.name || '…'}</span> 1</p><p className="text-ink-3"><span>Contact</span>, <span>Organisation</span></p></div></div>
      <dl className="grid gap-x-4 gap-y-2 border-t border-overlay/6 pt-3 sm:grid-cols-2">
        {t.fields.map(f => <div key={f.id} className={f.type === 'longtext' ? 'min-w-0 sm:col-span-2' : 'min-w-0'}><dt className="text-ink-3"><span translate="no" className="wrap-anywhere">{f.label || '…'}</span>{f.required && f.type !== 'checkbox' && ' *'}</dt><dd className="text-ink-1">{f.type === 'checkbox' ? <input type="checkbox" disabled aria-label={f.label || '…'} /> : <span translate="no" className="wrap-anywhere">{value(f)}</span>}</dd></div>)}
      </dl>
      {!t.fields.length && <p className="text-ink-3">Ce type n'a pas encore de champ.</p>}
      {(watched.length > 0 || must.length > 0) && (
        <div className="border-t border-overlay/6 pt-3"><p className="mb-1 font-medium text-ink-1">Ce qui sera signalé dans « À traiter »</p>
          <ul className="list-disc space-y-0.5 pl-4 text-ink-3">{watched.map(f => <li key={f.id}><span translate="no" className="wrap-anywhere">{f.label || '…'}</span> : <span>{f.watch ? `${f.watch} jour(s) avant la date` : 'le jour même'}</span></li>)}{must.map(f => <li key={`m${f.id}`}><span translate="no" className="wrap-anywhere">{f.label || '…'}</span> : <span>tant que le champ est vide</span></li>)}</ul></div>
      )}
    </div>
  );
}

function Editor({ type, types, grades }) {
  const navigate = useNavigate();
  const [first, setFirst] = useState(() => opened(type)), [t, setT] = useState(first);
  const [busy, setBusy] = useState(false), saved = useRef(false), form = useRef(null);
  const dirty = useMemo(() => JSON.stringify(bodyOf(t)) !== JSON.stringify(bodyOf(first)), [t, first]);
  useLeaveGuard(dirty && !saved.current);
  const set = (k, v) => setT(x => ({ ...x, [k]: v }));
  const setF = (i, v) => setT(x => ({ ...x, fields: x.fields.map((f, j) => (j === i ? { ...f, ...v } : f)) }));
  const move = (i, d) => setT(x => { const l = [...x.fields]; [l[i], l[i + d]] = [l[i + d], l[i]]; return { ...x, fields: l }; });
  const removed = type.fields.filter(f => !t.fields.some(x => x.key === f.key));
  const add = () => { const id = `n${++fresh}`; set('fields', [...t.fields, { id, label: '', type: 'text', optionsText: '' }]); setTimeout(() => document.getElementById(`champ-${id}`)?.focus(), 0); };
  const save = async e => {
    e.preventDefault();
    if (type.count > 0 && removed.length && !await confirmToast(`${removed.length} champ(s) retiré(s) : leurs valeurs ne seront plus visibles dans ${type.count} objet(s). Continuer ?`)) return;
    setBusy(true);
    try {
      if (type.id) await api.put(`/objects/types/${type.id}`, { ...bodyOf(t), expected: type.version }); else await api.post('/objects/types', bodyOf(t));
      saved.current = true; setFirst(t); toast.success('Type enregistré'); navigate(HERE);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  return (
    <EditorPage list={HERE} listLabel="Objets personnalisés" title={type.name || 'Nouveau type'} dirty={dirty} scroll previewLabel="Aperçu de la fiche" preview={<Preview t={t} types={types} />}
      actions={<><button type="button" onClick={() => navigate(HERE)} className={SECONDARY}>Annuler</button><button type="submit" form="type-objet" disabled={busy || !t.name.trim()} className={PRIMARY}>Enregistrer</button></>}>
      <form id="type-objet" ref={form} onSubmit={save} className="space-y-5 rounded-2xl border border-overlay/8 bg-surface-card p-4">
        <div className="grid gap-2 sm:grid-cols-[5rem_1fr_1fr]">
          <label className="text-[11px] text-ink-3">Icône<input value={t.icon} onChange={e => set('icon', e.target.value)} maxLength={8} placeholder="📦" className={`${INPUT} mt-0.5`} /></label>
          <label className="text-[11px] text-ink-3">Nom, au singulier<input value={t.name} onChange={e => set('name', e.target.value)} required maxLength={60} placeholder="Commande" className={`${INPUT} mt-0.5`} /></label>
          <label className="text-[11px] text-ink-3">Nom, au pluriel<input value={t.plural} onChange={e => set('plural', e.target.value)} maxLength={60} placeholder="Commandes" className={`${INPUT} mt-0.5`} /></label>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-ink-2 mb-1">Champs</legend>
          <p className="text-[11px] text-ink-3">Chaque objet a déjà un nom, un contact et une organisation.</p>
          {t.fields.map((f, i) => (
            <div key={f.id} role="group" aria-label={f.label || 'Nouveau champ'} className="flex flex-wrap items-center gap-1.5 rounded-xl border border-overlay/6 p-2">
              <input id={`champ-${f.id}`} value={f.label} onChange={e => setF(i, { label: e.target.value })} required maxLength={60} placeholder="Montant" aria-label="Nom du champ" className={`${INPUT} w-44!`} />
              <select value={f.type} onChange={e => setF(i, { type: e.target.value })} aria-label="Type du champ" className={`${INPUT} w-32!`}>{Object.entries(FIELD_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              {f.type === 'choice' && <input value={f.optionsText || ''} onChange={e => setF(i, { optionsText: e.target.value })} required placeholder="Payée, Expédiée, Livrée" aria-label="Choix, séparés par des virgules" className={`${INPUT} w-60!`} />}
              {f.type === 'object' && <select value={f.target || 'self'} onChange={e => setF(i, { target: e.target.value === 'self' ? 'self' : Number(e.target.value) })} aria-label="Type de l'objet nommé" className={`${INPUT} w-44!`}>{!type.id && <option value="self">Ce même type</option>}{types.map(x => <option key={x.id} value={x.id} translate="no">{x.name}</option>)}</select>}
              {f.type !== 'checkbox' && <label className="flex min-h-7 items-center gap-1 text-[11px] text-ink-3"><input type="checkbox" checked={!!f.required} onChange={e => setF(i, { required: e.target.checked })} className="accent-primary" />Obligatoire</label>}
              {f.type === 'date' && <label className="flex min-h-7 items-center gap-1 text-[11px] text-ink-3"><input type="checkbox" checked={Number.isInteger(f.watch)} onChange={e => setF(i, { watch: e.target.checked ? 30 : undefined })} className="accent-primary" />À surveiller</label>}
              {f.type === 'date' && Number.isInteger(f.watch) && <label className="flex items-center gap-1 text-[11px] text-ink-3"><input type="number" min="0" max="365" required value={f.watch} onChange={e => setF(i, { watch: Math.min(365, Math.max(0, Math.round(Number(e.target.value) || 0))) })} className={`${INPUT} w-16!`} /><span>jours avant</span></label>}
              <span className="ml-auto flex">
                <button type="button" disabled={!i} onClick={() => move(i, -1)} aria-label="Monter le champ" className="tap p-1 text-ink-4 hover:text-ink-1 disabled:opacity-30"><ArrowUp size={12} /></button>
                <button type="button" disabled={i === t.fields.length - 1} onClick={() => move(i, 1)} aria-label="Descendre le champ" className="tap p-1 text-ink-4 hover:text-ink-1 disabled:opacity-30"><ArrowDown size={12} /></button>
                <button type="button" onClick={() => set('fields', t.fields.filter((_, j) => j !== i))} aria-label="Retirer le champ" className="tap p-1 text-ink-4 hover:text-red-400"><X size={12} /></button>
              </span>
            </div>
          ))}
          <button type="button" onClick={add} className="tap text-xs text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={12} aria-hidden="true" /> Ajouter un champ</button>
        </fieldset>
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-semibold text-ink-2 mb-1">Qui voit ces objets</legend>
          <p className="text-[11px] text-ink-3">Aucun grade coché : toute l'équipe. Les fondateurs les voient toujours.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {grades.map(g => <label key={g.id} className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={t.gradeIds.includes(g.id)} onChange={e => set('gradeIds', e.target.checked ? [...t.gradeIds, g.id] : t.gradeIds.filter(x => x !== g.id))} className="accent-primary" /><span translate="no">{g.name}</span></label>)}
            {t.gradeIds.filter(id => grades.length && !grades.some(g => g.id === id)).map(id => <label key={id} className="flex items-center gap-1.5 text-xs text-ink-3"><input type="checkbox" checked onChange={() => set('gradeIds', t.gradeIds.filter(x => x !== id))} className="accent-primary" /><span>Grade supprimé</span></label>)}
          </div>
        </fieldset>
      </form>
    </EditorPage>
  );
}

export default function ObjectTypePage() {
  const { typeId } = useParams();
  const [types, setTypes] = useState(null), [grades, setGrades] = useState([]);
  useEffect(() => {
    api.get('/objects/types').then(r => setTypes(r.data?.types || [])).catch(() => setTypes([]));
    api.get('/grades').then(r => setGrades(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);
  if (!types) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  const type = typeId === 'nouveau' ? BLANK : types.find(t => String(t.id) === typeId);
  if (!type) return <div className="p-6 space-y-2"><p role="alert" className="text-sm text-ink-3">Type introuvable</p><Link to={HERE} className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  return <Editor key={typeId} type={type} types={types} grades={grades} />;
}
