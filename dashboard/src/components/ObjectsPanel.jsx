import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Boxes, Plus, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { FieldInput } from '../pages/objets/fields';
import { untilText } from '../utils/assets';
import ObjectPicker, { INPUT, searchObjects } from './ObjectPicker';
import { PRIMARY, SECONDARY } from './RecordPage';

const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };

// v22.4: an object written from the ticket, for its requester and linked to it at once
function Create({ ticketId, types, onDone, onCancel }) {
  const [typeId, setTypeId] = useState(types[0].id), [name, setName] = useState(''), [fields, setFields] = useState({}), [busy, setBusy] = useState(false);
  const type = types.find(t => t.id === typeId), must = (type.fields || []).filter(f => f.required && f.type !== 'checkbox');
  const save = async e => {
    e.preventDefault(); e.stopPropagation(); setBusy(true);
    try { await api.post('/objects', { typeId, name, fields, ticketId }); toast.success('Objet enregistré'); onDone(); } catch (err) { failed(err); setBusy(false); }
  };
  return (
    <form onSubmit={save} className="mt-1.5 space-y-2 rounded-xl border border-overlay/8 p-2.5" aria-label="Nouvel objet">
      {types.length > 1 && <label className="block text-[11px] text-ink-3">Type d'objet<select value={typeId} onChange={e => { setTypeId(Number(e.target.value)); setFields({}); }} className={`${INPUT} mt-0.5`}>{types.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}</select></label>}
      <label className="block text-[11px] text-ink-3">Nom<input autoFocus value={name} onChange={e => setName(e.target.value)} required maxLength={200} className={`${INPUT} mt-0.5`} /></label>
      {must.map(f => <FieldInput key={`${typeId}-${f.key}`} field={f} value={fields[f.key]} onChange={v => setFields(x => ({ ...x, [f.key]: v }))} />)}
      <p className="text-[11px] text-ink-3">Il sera au nom du demandeur, et lié à ce ticket.</p>
      <div className="flex flex-wrap gap-1.5"><button type="submit" disabled={busy || !name.trim()} className={PRIMARY}>Créer</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}

// Custom objects of a ticket (v13, utils/objects.js), with those of its requester one click away.
// Nothing is shown to who has no type to see. v22.4: what waits on each, and a new one written from here
export default function ObjectsPanel({ ticketId, panelCard, canEdit }) {
  const [data, setData] = useState(null), [creating, setCreating] = useState(false);
  const read = () => api.get(`/objects/ticket/${ticketId}`).then(r => (Array.isArray(r.data?.objects) ? r.data : null)).catch(() => null);
  useEffect(() => { let live = true; setCreating(false); read().then(d => { if (live) setData(d); }); return () => { live = false; }; }, [ticketId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data || !data.types?.length) return null;
  const act = async p => { try { setData((await p).data); } catch (err) { failed(err); } };
  const add = id => act(api.post(`/objects/ticket/${ticketId}`, { objectId: id }));
  const name = o => <Link to={`/objets/${o.id}`} translate="no" className="flex-1 min-w-0 truncate text-ink-2 hover:text-primary-light">{`${o.typeIcon ? `${o.typeIcon} ` : ''}${o.name}`} <span className="text-ink-4">{`· ${o.typeName}`}</span></Link>;
  return (
    <div className={panelCard}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-4 mb-1.5 inline-flex items-center gap-1.5"><Boxes size={12} aria-hidden="true" />Objets</p>
      {data.objects.length === 0 && <p className="text-xs text-ink-4 mb-1.5">Aucun objet lié.</p>}
      <ul className="space-y-1 mb-1.5">
        {data.objects.map(o => (
          <li key={o.id} className="text-xs">
            <div className="flex items-center gap-1.5">{name(o)}
              {canEdit && <button type="button" onClick={() => act(api.delete(`/objects/ticket/${ticketId}/${o.id}`))} aria-label={`Retirer « ${o.name} »`} className="tap text-ink-4 hover:text-red-400"><X size={11} /></button>}</div>
            {o.waits?.map(w => <p key={`${w.kind}${w.key}`} className={`flex items-center gap-1 text-[11px] ${w.late ? 'text-red-400' : 'text-amber-400'}`}><AlertTriangle size={10} className="shrink-0" aria-hidden="true" /><span className="min-w-0 wrap-anywhere"><span translate="no">{w.label}</span> : <span>{w.on ? untilText(w.on) : 'champ obligatoire vide'}</span></span></p>)}
          </li>
        ))}
      </ul>
      {canEdit && data.suggested.length > 0 && (
        <>
          <p className="text-[11px] text-ink-4 mb-1">Du demandeur ou de son organisation</p>
          <ul className="space-y-1 mb-1.5">
            {data.suggested.map(o => <li key={o.id} className="flex items-center gap-1.5 text-xs">{name(o)}<button type="button" onClick={() => add(o.id)} aria-label={`Lier « ${o.name} »`} className="tap text-ink-4 hover:text-primary-light"><Plus size={12} /></button></li>)}
          </ul>
        </>
      )}
      {canEdit && <ObjectPicker small onPick={o => o && add(o.id)} search={searchObjects()} label="Chercher un objet à lier" placeholder="Ajouter : nom ou valeur…" />}
      {canEdit && (creating ? <Create ticketId={ticketId} types={data.types} onCancel={() => setCreating(false)} onDone={() => { setCreating(false); read().then(d => d && setData(d)); }} />
        : <button type="button" onClick={() => setCreating(true)} className="tap mt-1.5 inline-flex items-center gap-1 text-xs text-primary-light hover:underline"><Plus size={12} aria-hidden="true" />Créer un objet pour ce ticket</button>)}
    </div>
  );
}
