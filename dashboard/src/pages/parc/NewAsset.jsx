import React, { useState } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import ObjectPicker, { INPUT, searchPeople } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { ASSET_STATUS } from '../../utils/assets';

// A new element of the inventory: what is known of it now, the rest is filled in on its page
const LABEL = 'text-[11px] text-ink-3';
export default function NewAsset({ types, orgs, onCreated, onCancel }) {
  const [a, setA] = useState({ typeId: types[0]?.id || '', name: '', status: 'in_use', serial: '', location: '', owner: null, ownerOrgId: '', fields: {}, notes: '', warrantyEndsOn: '', supportEndsOn: '', cost: '', seats: '', licenceExpiresOn: '', loanable: false });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setA(x => ({ ...x, [k]: v }));
  const type = types.find(t => t.id === Number(a.typeId));
  const create = async e => {
    e.preventDefault(); setBusy(true);
    try {
      const { owner, ...rest } = a;
      const { data } = await api.post('/assets', { ...rest, typeId: Number(a.typeId), ownerContactId: owner?.contactId || null, ownerOrgId: a.ownerOrgId || null, warrantyEndsOn: a.warrantyEndsOn || null, supportEndsOn: a.supportEndsOn || null,
        licenceExpiresOn: a.licenceExpiresOn || null, seats: a.seats === '' ? null : Number(a.seats), cost: a.cost === '' ? null : Number(a.cost) });
      toast.success('Élément enregistré'); onCreated(data);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  return (
    <form onSubmit={create} className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3 max-w-3xl">
      <h2 className="text-sm font-semibold text-ink-1">Nouvel élément</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LABEL}>Nom de l'élément<input autoFocus required value={a.name} onChange={e => set('name', e.target.value)} maxLength={150} placeholder="PC-COMPTA-07" className={`${INPUT} mt-0.5`} /></label>
        <label className={LABEL}>Type<select value={a.typeId} onChange={e => setA(x => ({ ...x, typeId: e.target.value, fields: {} }))} translate="no" className={`${INPUT} mt-0.5`}>{types.map(t => <option key={t.id} value={t.id}>{`${t.icon ? `${t.icon} ` : ''}${t.name}`}</option>)}</select></label>
        <label className={LABEL}>Statut<select value={a.status} onChange={e => set('status', e.target.value)} className={`${INPUT} mt-0.5`}>{Object.entries(ASSET_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className={LABEL}>N° de série<input value={a.serial} onChange={e => set('serial', e.target.value)} maxLength={100} className={`${INPUT} mt-0.5`} /></label>
        <label className={LABEL}>Lieu<input value={a.location} onChange={e => set('location', e.target.value)} maxLength={200} placeholder="Bâtiment, bureau…" className={`${INPUT} mt-0.5`} /></label>
        <div className={`${LABEL} space-y-0.5`}><span>Propriétaire</span><ObjectPicker value={a.owner} onPick={x => set('owner', x)} search={searchPeople(false)} label="Propriétaire" placeholder="Nom ou adresse e-mail" /></div>
        <label className={LABEL}>Organisation<select value={a.ownerOrgId} onChange={e => set('ownerOrgId', Number(e.target.value) || '')} className={`${INPUT} mt-0.5`}><option value="">Aucune</option>{orgs.map(o => <option key={o.id} value={o.id} translate="no">{o.name}</option>)}</select></label>
        {(type?.fields || []).map(f => (
          <label key={f.key} className={LABEL}><span translate="no">{f.label}</span>
            {f.type === 'choice'
              ? <select value={a.fields[f.key] ?? ''} onChange={e => set('fields', { ...a.fields, [f.key]: e.target.value })} translate="no" className={`${INPUT} mt-0.5`}><option value="">—</option>{f.options.map(o => <option key={o} value={o}>{o}</option>)}</select>
              : <input type={{ number: 'number', date: 'date' }[f.type] || 'text'} step={f.type === 'number' ? 'any' : undefined} value={a.fields[f.key] ?? ''} onChange={e => set('fields', { ...a.fields, [f.key]: e.target.value })} className={`${INPUT} mt-0.5`} />}
          </label>
        ))}
      </div>
      <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={a.loanable} onChange={e => set('loanable', e.target.checked)} className="accent-primary" />Se prête (réservations, remise et retour)</label>
      <details className="text-xs">
        <summary className="cursor-pointer text-ink-3 hover:text-ink-1">Garantie, licence et notes</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <label className={LABEL}>Fin de garantie<input type="date" value={a.warrantyEndsOn} onChange={e => set('warrantyEndsOn', e.target.value)} className={`${INPUT} mt-0.5`} /></label>
          <label className={LABEL}>Fin du support éditeur<input type="date" value={a.supportEndsOn} onChange={e => set('supportEndsOn', e.target.value)} className={`${INPUT} mt-0.5`} /></label>
          <label className={LABEL}>Coût<input type="number" min="0" step="0.01" value={a.cost} onChange={e => set('cost', e.target.value)} className={`${INPUT} mt-0.5`} /></label>
          <label className={LABEL}>Sièges (licence)<input type="number" min="1" value={a.seats} onChange={e => set('seats', e.target.value)} placeholder="vide : pas une licence" className={`${INPUT} mt-0.5`} /></label>
          <label className={LABEL}>Échéance de licence<input type="date" value={a.licenceExpiresOn} onChange={e => set('licenceExpiresOn', e.target.value)} className={`${INPUT} mt-0.5`} /></label>
          <label className={`${LABEL} sm:col-span-3`}>Notes<textarea value={a.notes} onChange={e => set('notes', e.target.value)} rows={2} maxLength={5000} className={`${INPUT} mt-0.5`} /></label>
        </div>
      </details>
      <div className="flex gap-1.5"><button type="submit" disabled={busy || !a.name.trim() || !a.typeId} className={PRIMARY}>Créer l'élément</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}
