import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { INPUT } from '../../components/ObjectPicker';
import { ask } from '../../utils/ask';
import { OWNER_RULES } from '../../utils/assets';

// The types of the inventory and their fields (founders and the « Paramètres » permission)
const FIELD_TYPES = { text: 'Texte', number: 'Nombre', date: 'Date', choice: 'Choix' };

export default function TypesEditor({ types, onChange }) {
  const [editing, setEditing] = useState(null);
  const save = async t => {
    try {
      const body = { name: t.name, icon: t.icon, ownerRule: t.ownerRule, fields: t.fields.map(f => ({ ...f, options: f.type === 'choice' ? String(f.optionsText ?? (f.options || []).join(', ')) : undefined })) };
      const r = t.id ? await api.put(`/assets/types/${t.id}`, body) : await api.post('/assets/types', body);
      onChange(r.data.types); setEditing(null); toast.success('Type enregistré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const del = async t => { if (!await ask(`Supprimer le type « ${t.name} » ?`)) return; try { onChange((await api.delete(`/assets/types/${t.id}`)).data.types); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const e = editing;
  const setE = (k, v) => setEditing(x => ({ ...x, [k]: v }));
  const setF = (i, k, v) => setEditing(x => ({ ...x, fields: x.fields.map((f, j) => (j === i ? { ...f, [k]: v } : f)) }));
  return (
    <div className="space-y-2">
      <ul className="flex flex-wrap gap-1.5">
        {types.map(t => (
          <li key={t.id} className="inline-flex items-center gap-1 rounded-lg border border-overlay/8 px-2 py-1 text-xs">
            <button type="button" onClick={() => setEditing({ ...t, fields: t.fields.map(f => ({ ...f, optionsText: (f.options || []).join(', ') })) })} className="text-ink-1 hover:underline">{`${t.icon ? `${t.icon} ` : ''}${t.name}`}</button>
            <span className="text-ink-4">{`· ${t.count}`}</span>
            <button type="button" onClick={() => del(t)} aria-label={`Supprimer le type « ${t.name} »`} className="text-ink-4 hover:text-red-400"><Trash2 size={11} /></button>
          </li>
        ))}
        <li><button type="button" onClick={() => setEditing({ name: '', icon: '', fields: [] })} className="inline-flex items-center gap-1 px-2 py-1 text-xs text-ink-3 hover:text-ink-1"><Plus size={11} /> Nouveau type</button></li>
      </ul>
      {e && (
        <div className="rounded-xl border border-overlay/8 p-3 space-y-2">
          <div className="flex gap-2">
            <input value={e.icon || ''} onChange={x => setE('icon', x.target.value)} maxLength={8} placeholder="💻" aria-label="Icône du type" className={`${INPUT} w-14!`} />
            <input value={e.name} onChange={x => setE('name', x.target.value)} maxLength={60} placeholder="Ordinateur portable" aria-label="Nom du type" className={INPUT} />
          </div>
          <label className="block text-[11px] text-ink-3">Qui doit l'avoir, pour le signaler sinon
            <select value={e.ownerRule || 'any'} onChange={x => setE('ownerRule', x.target.value)} className={`${INPUT} mt-0.5`}>{Object.entries(OWNER_RULES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          {e.fields.map((f, i) => (
            <div key={i} className="flex flex-wrap gap-1.5">
              <input value={f.label} onChange={x => setF(i, 'label', x.target.value)} maxLength={60} placeholder="Processeur" aria-label="Nom du champ" className={`${INPUT} w-40!`} />
              <select value={f.type} onChange={x => setF(i, 'type', x.target.value)} aria-label="Type du champ" className={`${INPUT} w-28!`}>{Object.entries(FIELD_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              {f.type === 'choice' && <input value={f.optionsText || ''} onChange={x => setF(i, 'optionsText', x.target.value)} placeholder="Windows, macOS, Linux" aria-label="Choix, séparés par des virgules" className={`${INPUT} flex-1`} />}
              <button type="button" onClick={() => setEditing(x => ({ ...x, fields: x.fields.filter((_, j) => j !== i) }))} aria-label="Retirer le champ" className="p-1 text-ink-4 hover:text-red-400"><X size={12} /></button>
            </div>
          ))}
          <button type="button" onClick={() => setEditing(x => ({ ...x, fields: [...x.fields, { label: '', type: 'text' }] }))} className="text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={11} /> Ajouter un champ</button>
          <div className="flex gap-2">
            <button type="button" onClick={() => save(e)} disabled={!e.name.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer le type</button>
            <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg text-xs text-ink-3 border border-overlay/8">Annuler</button>
          </div>
        </div>
      )}
    </div>
  );
}
