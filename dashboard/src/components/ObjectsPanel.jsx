import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, Plus, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import ObjectPicker, { searchObjects } from './ObjectPicker';

// Custom objects of a ticket (v13, utils/objects.js), with those of its requester one click away.
// Nothing is shown to who has no type to see.
export default function ObjectsPanel({ ticketId, panelCard, canEdit }) {
  const [data, setData] = useState(null);
  useEffect(() => { let live = true; api.get(`/objects/ticket/${ticketId}`).then(r => { if (live) setData(Array.isArray(r.data?.objects) ? r.data : null); }).catch(() => { if (live) setData(null); }); return () => { live = false; }; }, [ticketId]);
  if (!data || !data.types?.length) return null;
  const act = async p => { try { setData((await p).data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const add = id => act(api.post(`/objects/ticket/${ticketId}`, { objectId: id }));
  const name = o => <Link to={`/objets/${o.id}`} translate="no" className="flex-1 min-w-0 truncate text-ink-2 hover:text-primary-light">{`${o.typeIcon ? `${o.typeIcon} ` : ''}${o.name}`} <span className="text-ink-4">{`· ${o.typeName}`}</span></Link>;
  return (
    <div className={panelCard}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-4 mb-1.5 inline-flex items-center gap-1.5"><Boxes size={12} aria-hidden="true" />Objets</p>
      {data.objects.length === 0 && <p className="text-xs text-ink-4 mb-1.5">Aucun objet lié.</p>}
      <ul className="space-y-1 mb-1.5">
        {data.objects.map(o => (
          <li key={o.id} className="flex items-center gap-1.5 text-xs">{name(o)}
            {canEdit && <button type="button" onClick={() => act(api.delete(`/objects/ticket/${ticketId}/${o.id}`))} aria-label={`Retirer « ${o.name} »`} className="tap text-ink-4 hover:text-red-400"><X size={11} /></button>}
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
    </div>
  );
}

// Those of a contact, on their card
export function ContactObjects({ contactId }) {
  const [list, setList] = useState([]);
  useEffect(() => { api.get('/objects', { params: { contact: contactId, limit: 50 } }).then(r => setList(r.data?.objects || [])).catch(() => setList([])); }, [contactId]);
  if (!list.length) return null;
  return (
    <div>
      <h3 className="text-xs text-ink-4 mb-1.5">Objets</h3>
      <ul className="space-y-1 text-sm">{list.map(o => <li key={o.id} translate="no"><Link to={`/objets/${o.id}`} className="text-ink-1 hover:underline">{o.name}</Link> <span className="text-xs text-ink-4">{`· ${o.typeName}`}</span></li>)}</ul>
    </div>
  );
}
