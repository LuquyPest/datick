import React, { useCallback, useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import DataList, { eachRow } from '../components/DataList';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import TagPill, { ColorChoice } from '../components/TagPill';
import useDialog from '../hooks/useDialog';
import { fmtDate } from '../utils/format';

// Réglages → Tags (v16.5): a list with the tickets of each; a tag is changed or merged on its page (TagPage.jsx)
function NewTag({ onClose, onSaved }) {
  const dialogRef = useDialog(onClose);
  const [name, setName] = useState(''), [color, setColor] = useState('#6366f1'), [saving, setSaving] = useState(false);
  const submit = async e => {
    e.preventDefault();
    setSaving(true);
    try { await api.post('/tags', { name: name.trim(), color }); toast.success('Tag créé'); onSaved(); onClose(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <form ref={dialogRef} onSubmit={submit} className="bg-surface-card border border-overlay/8 rounded-2xl p-6 w-full max-w-sm shadow-2xl space-y-4">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-ink-1">Nouveau tag</h2><button type="button" aria-label="Fermer" onClick={onClose} className="tap text-ink-3 hover:text-ink-1"><X size={16} /></button></div>
        <div><label htmlFor="tags-1" className="text-xs text-ink-3 mb-1.5 block">Nom</label>
          <input id="tags-1" value={name} onChange={e => setName(e.target.value)} maxLength={50} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary" /></div>
        <div className="space-y-1.5"><p className="text-xs text-ink-3">Couleur</p><ColorChoice value={color} onChange={setColor} /></div>
        {name.trim() && <TagPill name={name.trim()} color={color} />}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={SECONDARY}>Annuler</button><button type="submit" disabled={saving || !name.trim()} className={PRIMARY}>Créer</button></div>
      </form>
    </div>
  );
}

const COLUMNS = [
  { id: 'name', label: 'Tag', text: t => t.name, render: t => <TagPill name={t.name} color={t.color} /> },
  { id: 'tickets', label: 'Tickets', text: t => String(t.tickets ?? 0), sort: t => t.tickets ?? 0, render: t => (t.tickets ? <Link to={`/tickets?tag=${t.id}`} aria-label={`${t.tickets} ticket(s) : ${t.name}`} className="text-primary-light hover:underline tabular-nums">{t.tickets}</Link> : <span className="tabular-nums">0</span>) },
  { id: 'open', label: 'Ouverts', text: t => String(t.open ?? 0), sort: t => t.open ?? 0, render: t => <span className="tabular-nums">{t.open ?? 0}</span> },
  { id: 'last', label: 'Dernier ticket', text: t => (t.lastAt ? fmtDate(t.lastAt, { dateStyle: 'short' }) : ''), sort: t => (t.lastAt ? new Date(t.lastAt).getTime() : null) },
  { id: 'created', label: 'Créé le', text: t => (t.created_at ? fmtDate(t.created_at, { dateStyle: 'short' }) : ''), sort: t => (t.created_at ? new Date(t.created_at).getTime() : null), off: true },
];
const FILTERS = [{ id: 'usage', label: 'Usage', options: [{ value: 'oui', label: 'Sur au moins un ticket' }, { value: 'non', label: 'Sur aucun ticket' }], match: (t, v) => !!t.tickets === (v === 'oui') }];

export default function Tags() {
  const [tags, setTags] = useState(null), [adding, setAdding] = useState(false);
  const load = useCallback(() => api.get('/tags', { params: { counts: 1 } }).then(r => setTags(Array.isArray(r.data) ? r.data : [])).catch(() => setTags(false)), []);
  useEffect(() => { load(); }, [load]);
  if (tags === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const recolor = { id: 'color', label: 'Changer la couleur', render: go => <ColorChoice value="" onChange={go} />, run: async (rows, color) => { await eachRow(rows, t => api.patch(`/tags/${t.id}`, { color })); load(); } };
  return (
    <div className="p-4 sm:p-6 space-y-5">
      {adding && <NewTag onClose={() => setAdding(false)} onSaved={load} />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1"><h1 className="text-xl font-bold text-ink-1">Tags</h1><p className="text-sm text-ink-3 mt-0.5">Des étiquettes à poser sur les tickets, pour les retrouver, les compter ou déclencher une règle.</p></div>
        <button type="button" onClick={() => setAdding(true)} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau tag</button>
      </div>
      <DataList id="tags" label="Tags" rows={tags} columns={COLUMNS} filters={FILTERS} actions={[recolor]} href={t => `/reglages/tags/${t.id}`} defaultSort="name:asc" searchLabel="Rechercher un tag"
        empty={<p>Aucun tag créé</p>} />
    </div>
  );
}
