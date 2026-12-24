import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { ask } from '../../utils/ask';
import { OWNER_RULES } from '../../utils/assets';
import ReadyTypes from './ReadyTypes';

// The types of the inventory and their fields (founders and the « Paramètres » permission).
// v19.4: a list that says what each one holds, one open at a time, and ready ones to add
const FIELD_TYPES = { text: 'Texte', number: 'Nombre', date: 'Date', choice: 'Choix' };
const EMPTY = { name: '', icon: '', fields: [] };
const opened = t => ({ ...t, fields: t.fields.map(f => ({ ...f, optionsText: (f.options || []).join(', ') })) });

function TypeForm({ type, onSave, onCancel }) {
  const [first] = useState(type), [e, setEditing] = useState(first);
  const [saving, setSaving] = useState(false);
  useLeaveGuard(!saving && e !== first);
  const setE = (k, v) => setEditing(x => ({ ...x, [k]: v }));
  const setF = (i, k, v) => setEditing(x => ({ ...x, fields: x.fields.map((f, j) => (j === i ? { ...f, [k]: v } : f)) }));
  const save = async () => { setSaving(true); if (!await onSave(e)) setSaving(false); };
  return (
    <div className="rounded-xl border border-overlay/8 p-3 space-y-2">
      <div className="flex gap-2">
        <input value={e.icon || ''} onChange={x => setE('icon', x.target.value)} maxLength={8} placeholder="💻" aria-label="Icône du type" className={`${INPUT} w-14!`} />
        <input autoFocus value={e.name} onChange={x => setE('name', x.target.value)} maxLength={60} placeholder="Ordinateur portable" aria-label="Nom du type" className={INPUT} />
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
        <button type="button" onClick={save} disabled={saving || !e.name.trim()} className={PRIMARY}>Enregistrer le type</button>
        <button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button>
      </div>
    </div>
  );
}

export default function TypesEditor({ types, onChange }) {
  const [params] = useSearchParams();
  const [open, setOpen] = useState(params.get('nouveau') ? 'new' : null); // the id of a type, 'new' or 'ready'
  const save = async t => {
    try {
      const body = { name: t.name, icon: t.icon, ownerRule: t.ownerRule, fields: t.fields.map(f => ({ ...f, options: f.type === 'choice' ? String(f.optionsText ?? (f.options || []).join(', ')) : undefined })) };
      const r = t.id ? await api.put(`/assets/types/${t.id}`, body) : await api.post('/assets/types', body);
      onChange(r.data.types); setOpen(null); toast.success('Type enregistré'); return true;
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return false; }
  };
  const del = async t => { if (!await ask(`Supprimer le type « ${t.name} » ?`)) return; try { onChange((await api.delete(`/assets/types/${t.id}`)).data.types); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const close = () => setOpen(null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="mr-auto text-xs text-ink-3">Chaque élément a un type, qui dit les champs à remplir.</p>
        <button type="button" onClick={() => setOpen(open === 'ready' ? null : 'ready')} aria-expanded={open === 'ready'} className={SECONDARY}><Sparkles size={12} aria-hidden="true" />Types prêts</button>
        <button type="button" onClick={() => setOpen('new')} className={PRIMARY}><Plus size={12} aria-hidden="true" />Nouveau type</button>
      </div>
      {open === 'ready' && <ReadyTypes types={types} onAdded={list => { onChange(list); close(); }} />}
      {open === 'new' && <TypeForm type={EMPTY} onSave={save} onCancel={close} />}
      {types.length > 0 && <ul className="divide-y divide-overlay/5 rounded-xl border border-overlay/8">
        {types.map(t => (
          <li key={t.id} className="p-3">
            {open === t.id ? <TypeForm type={opened(t)} onSave={save} onCancel={close} /> : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm font-medium text-ink-1 wrap-anywhere"><span translate="no">{`${t.icon ? `${t.icon} ` : ''}${t.name}`}</span> <span className="ml-1 text-xs font-normal text-ink-3">{`${t.count} élément(s)`}</span></p>
                  <p className="text-xs text-ink-3">{t.fields.length ? <span translate="no" className="wrap-anywhere">{t.fields.map(f => f.label).join(', ')}</span> : <span>Aucun champ</span>}</p>
                </div>
                <button type="button" onClick={() => setOpen(t.id)} aria-label={`Modifier le type « ${t.name} »`} className={SECONDARY}><Pencil size={12} aria-hidden="true" />Modifier</button>
                <button type="button" onClick={() => del(t)} disabled={t.count > 0} title={t.count > 0 ? 'Un type encore utilisé ne se supprime pas' : undefined} aria-label={`Supprimer le type « ${t.name} »`} className={SECONDARY}><Trash2 size={12} aria-hidden="true" /></button>
              </div>
            )}
          </li>
        ))}
      </ul>}
    </div>
  );
}
