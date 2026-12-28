import React, { useState } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import ObjectPicker, { INPUT, searchContacts } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { CARD, FieldInput, fail } from './fields';

export default function NewObject({ type, orgs, onCreated, onCancel }) {
  const [v, setV] = useState({ name: '', contact: null, organizationId: '', fields: {} });
  const [busy, setBusy] = useState(false);
  const set = (k, x) => setV(y => ({ ...y, [k]: x }));
  const save = async e => {
    e.preventDefault(); setBusy(true);
    try {
      const { data } = await api.post('/objects', { typeId: type.id, name: v.name, contactId: v.contact?.id || null, organizationId: v.organizationId || null, fields: v.fields });
      toast.success('Objet enregistré'); onCreated(data);
    } catch (err) { fail(err); setBusy(false); }
  };
  return (
    <form onSubmit={save} className={`${CARD} space-y-3 max-w-3xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Nouvel objet</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-[11px] text-ink-3 sm:col-span-2">Nom<input autoFocus value={v.name} onChange={e => set('name', e.target.value)} required maxLength={200} className={`${INPUT} mt-0.5`} /></label>
        <div className="text-[11px] text-ink-3 space-y-0.5"><span>Contact</span><ObjectPicker value={v.contact} onPick={x => set('contact', x)} search={searchContacts} label="Contact" placeholder="Chercher un contact…" /></div>
        <label className="text-[11px] text-ink-3">Organisation
          <select value={v.organizationId} onChange={e => set('organizationId', Number(e.target.value) || '')} className={`${INPUT} mt-0.5`}><option value="">Aucune</option>{orgs.map(x => <option key={x.id} value={x.id} translate="no">{x.name}</option>)}</select>
        </label>
        {type.fields.map(f => <FieldInput key={f.key} field={f} value={v.fields[f.key]} onChange={x => setV(y => ({ ...y, fields: { ...y.fields, [f.key]: x } }))} />)}
      </div>
      <div className="flex gap-1.5"><button type="submit" disabled={busy || !v.name.trim()} className={PRIMARY}>Créer</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}
