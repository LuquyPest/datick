import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import api from '../api';

export const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';

// What can be chosen by typing a name: contacts, or the custom objects of a type (v13)
export const searchContacts = q => api.get('/profiles', { params: { q } }).then(r => (r.data?.members || []).filter(m => m.contact_id).slice(0, 8).map(m => ({ id: m.contact_id, name: m.tag, detail: m.email })));
export const searchObjects = typeId => q => api.get('/objects', { params: { q, type: typeId || undefined, limit: 8 } }).then(r => (r.data?.objects || []).map(o => ({ id: o.id, name: o.name, detail: o.typeName })));
// v15.3: elements of the inventory; people to hand one over to (contacts, with or without tickets, and the
// staff when « staff » is true)
export const searchAssets = except => q => api.get('/assets', { params: { q, limit: 9 } }).then(r => (r.data?.assets || []).filter(a => String(a.id) !== String(except)).slice(0, 8).map(a => ({ id: a.id, name: a.name, detail: [a.typeName, a.serial].filter(Boolean).join(' · ') })));
export const searchPeople = staff => q => api.get('/assets/loans/people', { params: { q } }).then(r => (r.data?.people || []).filter(p => staff || p.contactId).map(p => ({ id: p.contactId ? `c${p.contactId}` : `s${p.staffId}`, contactId: p.contactId, staffId: p.staffId, name: p.name, detail: p.detail })));
export const searchTickets = q => api.get('/search', { params: { q } }).then(r => (r.data?.tickets || []).map(t => ({ id: t.id, name: `#${t.id} ${t.subject || ''}`, detail: t.owner_tag })));

// value: { id, name } or null · onPick(null) empties it. Without « value », a box that only adds.
export default function ObjectPicker({ value = null, onPick, search, label, placeholder, small = false, autoFocus = false }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!q.trim()) { setFound(null); return undefined; }
    let live = true;
    const t = setTimeout(() => search(q.trim()).then(l => { if (live) setFound(l); }).catch(() => { if (live) setFound([]); }), 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  if (value) return (
    <span className={`${INPUT} flex items-center gap-1.5`}>
      <span className="flex-1 min-w-0 truncate" translate="no">{value.name}</span>
      <button type="button" onClick={() => onPick(null)} aria-label={`Retirer « ${value.name} »`} className="tap text-ink-4 hover:text-red-400"><X size={12} /></button>
    </span>
  );
  const pick = x => { setQ(''); setFound(null); onPick(x); };
  return (
    <div className="relative" onKeyDown={e => {
      if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); }
      // Inside a form, Enter in the box takes the first result instead of sending the form
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (found?.[0]) pick(found[0]); }
    }}>
      <input autoFocus={autoFocus} value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} aria-label={label} className={INPUT} />
      {found && (
        <ul className="absolute z-10 mt-1 w-full rounded-xl border border-overlay/8 bg-surface-elevated shadow-card max-h-48 overflow-y-auto">
          {found.length === 0 && <li className="px-2.5 py-1.5 text-xs text-ink-4">Aucun résultat.</li>}
          {found.map(x => (
            <li key={x.id}><button type="button" onClick={() => pick(x)} translate="no" className={`w-full text-left px-2.5 ${small ? 'py-1' : 'py-1.5'} text-xs text-ink-2 hover:bg-overlay/5`}>{x.detail ? `${x.name} · ${x.detail}` : x.name}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
