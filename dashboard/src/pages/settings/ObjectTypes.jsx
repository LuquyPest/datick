import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Plus, X } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../../utils/confirmToast';
import { INPUT } from '../../components/ObjectPicker';

// The types of custom objects (v13): their name, their fields, who sees them
const FIELD_TYPES = { text: 'Texte', longtext: 'Texte long', number: 'Nombre', date: 'Date', checkbox: 'Case à cocher', choice: 'Choix', link: 'Lien', object: 'Autre objet' };
const BLANK = { name: '', plural: '', icon: '', fields: [], gradeIds: [] };

function Editor({ type, types, grades, onSaved, onClose }) {
  const [t, setT] = useState(() => ({ ...type, fields: type.fields.map(f => ({ ...f, optionsText: (f.options || []).join(', ') })) }));
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setT(x => ({ ...x, [k]: v }));
  const setF = (i, v) => setT(x => ({ ...x, fields: x.fields.map((f, j) => (j === i ? { ...f, ...v } : f)) }));
  const move = (i, d) => setT(x => { const l = [...x.fields]; [l[i], l[i + d]] = [l[i + d], l[i]]; return { ...x, fields: l }; });
  const removed = type.fields.filter(f => !t.fields.some(x => x.key === f.key));
  const save = async e => {
    e.preventDefault();
    if (type.count > 0 && removed.length && !await confirmToast(`${removed.length} champ(s) retiré(s) : leurs valeurs ne seront plus visibles dans ${type.count} objet(s). Continuer ?`)) return;
    setBusy(true);
    try {
      const body = { name: t.name, plural: t.plural, icon: t.icon, gradeIds: t.gradeIds, fields: t.fields.map(({ optionsText, ...f }) => ({ ...f, options: f.type === 'choice' ? optionsText : undefined, target: f.type === 'object' ? f.target || 'self' : undefined })) };
      const { data } = type.id ? await api.put(`/objects/types/${type.id}`, body) : await api.post('/objects/types', body);
      toast.success('Type enregistré'); onSaved(data.types);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  return (
    <form onSubmit={save} className="rounded-2xl border border-overlay/8 bg-surface-card p-4 space-y-4">
      <div className="grid gap-2 sm:grid-cols-[5rem_1fr_1fr]">
        <label className="text-[11px] text-ink-3">Icône<input value={t.icon} onChange={e => set('icon', e.target.value)} maxLength={8} placeholder="📦" className={`${INPUT} mt-0.5`} /></label>
        <label className="text-[11px] text-ink-3">Nom, au singulier<input value={t.name} onChange={e => set('name', e.target.value)} required maxLength={60} placeholder="Commande" className={`${INPUT} mt-0.5`} /></label>
        <label className="text-[11px] text-ink-3">Nom, au pluriel<input value={t.plural} onChange={e => set('plural', e.target.value)} maxLength={60} placeholder="Commandes" className={`${INPUT} mt-0.5`} /></label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-ink-2 mb-1">Champs</legend>
        <p className="text-[11px] text-ink-4">Chaque objet a déjà un nom, un contact et une organisation.</p>
        {t.fields.map((f, i) => (
          <div key={f.key || `n${i}`} className="flex flex-wrap items-center gap-1.5">
            <input value={f.label} onChange={e => setF(i, { label: e.target.value })} required maxLength={60} placeholder="Montant" aria-label="Nom du champ" className={`${INPUT} w-44!`} />
            <select value={f.type} onChange={e => setF(i, { type: e.target.value })} aria-label="Type du champ" className={`${INPUT} w-32!`}>{Object.entries(FIELD_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            {f.type === 'choice' && <input value={f.optionsText || ''} onChange={e => setF(i, { optionsText: e.target.value })} required placeholder="Payée, Expédiée, Livrée" aria-label="Choix, séparés par des virgules" className={`${INPUT} w-60!`} />}
            {f.type === 'object' && <select value={f.target || 'self'} onChange={e => setF(i, { target: e.target.value === 'self' ? 'self' : Number(e.target.value) })} aria-label="Type de l'objet nommé" className={`${INPUT} w-44!`}>{!type.id && <option value="self">Ce même type</option>}{types.map(x => <option key={x.id} value={x.id} translate="no">{x.name}</option>)}</select>}
            {f.type !== 'checkbox' && <label className="flex items-center gap-1 text-[11px] text-ink-3"><input type="checkbox" checked={!!f.required} onChange={e => setF(i, { required: e.target.checked })} className="accent-primary" />Obligatoire</label>}
            <span className="ml-auto flex">
              <button type="button" disabled={!i} onClick={() => move(i, -1)} aria-label="Monter le champ" className="tap p-1 text-ink-4 hover:text-ink-1 disabled:opacity-30"><ArrowUp size={12} /></button>
              <button type="button" disabled={i === t.fields.length - 1} onClick={() => move(i, 1)} aria-label="Descendre le champ" className="tap p-1 text-ink-4 hover:text-ink-1 disabled:opacity-30"><ArrowDown size={12} /></button>
              <button type="button" onClick={() => set('fields', t.fields.filter((_, j) => j !== i))} aria-label="Retirer le champ" className="tap p-1 text-ink-4 hover:text-red-400"><X size={12} /></button>
            </span>
          </div>
        ))}
        <button type="button" onClick={() => set('fields', [...t.fields, { label: '', type: 'text', optionsText: '' }])} className="text-xs text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={12} aria-hidden="true" /> Ajouter un champ</button>
      </fieldset>
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-semibold text-ink-2 mb-1">Qui voit ces objets</legend>
        <p className="text-[11px] text-ink-4">Aucun grade coché : toute l'équipe. Les fondateurs les voient toujours.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {grades.map(g => <label key={g.id} className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={t.gradeIds.includes(g.id)} onChange={e => set('gradeIds', e.target.checked ? [...t.gradeIds, g.id] : t.gradeIds.filter(x => x !== g.id))} className="accent-primary" /><span translate="no">{g.name}</span></label>)}
          {t.gradeIds.filter(id => grades.length && !grades.some(g => g.id === id)).map(id => <label key={id} className="flex items-center gap-1.5 text-xs text-ink-3"><input type="checkbox" checked onChange={() => set('gradeIds', t.gradeIds.filter(x => x !== id))} className="accent-primary" /><span>Grade supprimé</span></label>)}
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !t.name.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer</button>
        <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-xs text-ink-3 border border-overlay/8">Annuler</button>
      </div>
    </form>
  );
}

export default function ObjectTypes() {
  const [types, setTypes] = useState(null);
  const [grades, setGrades] = useState([]);
  const [editing, setEditing] = useState(null);
  useEffect(() => {
    api.get('/objects/types').then(r => setTypes(r.data?.types || [])).catch(() => setTypes([]));
    api.get('/grades').then(r => setGrades(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);
  if (!types) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  const remove = async t => {
    if (!await confirmToast(`Supprimer le type « ${t.name} » ?`)) return;
    try { setTypes((await api.delete(`/objects/types/${t.id}`)).data.types); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  return (
    <div className="p-6 space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Objets personnalisés</h1>
        <p className="text-sm text-ink-3 mt-1">Ce que l'équipe suit en plus des tickets : commandes, contrats, véhicules, logements… Les ordinateurs et les logiciels ont déjà leur place dans le Parc.</p>
      </div>
      {editing ? <Editor key={editing.id || 'new'} type={editing} types={types} grades={grades} onSaved={l => { setTypes(l); setEditing(null); }} onClose={() => setEditing(null)} /> : (
        <button type="button" onClick={() => setEditing(BLANK)} className="px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-white inline-flex items-center gap-1.5"><Plus size={13} aria-hidden="true" /> Nouveau type</button>
      )}
      <ul className="space-y-2">
        {types.map(t => (
          <li key={t.id} className="rounded-xl border border-overlay/6 bg-surface-card px-4 py-3 flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink-1" translate="no">{`${t.icon ? `${t.icon} ` : ''}${t.name}`}</p>
              <p className="text-[11px] text-ink-4">{`${t.count} objet(s) · ${t.fields.length} champ(s)`}{t.gradeIds.length > 0 && <>{' · '}<span>Réservé à</span> <span translate="no">{t.gradeIds.map(g => grades.find(x => x.id === g)?.name || `#${g}`).join(', ')}</span></>}</p>
            </div>
            <button type="button" onClick={() => setEditing(t)} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1">Modifier</button>
            <button type="button" onClick={() => remove(t)} disabled={t.count > 0} title={t.count > 0 ? 'Supprime d\'abord ses objets' : undefined} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3 hover:text-red-400 disabled:opacity-50">Supprimer</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
