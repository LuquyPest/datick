import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Plus } from 'lucide-react';
import api from '../api';
import DataList, { eachRow } from '../components/DataList';
import { StateBadge } from '../components/EditorPage';
import { PRIMARY } from '../components/RecordPage';

// Checklists the staff follows on a ticket, by subject (or for every ticket). v16.4: a list; each one
// has its page (ProcedurePage.jsx)
const STATE = [{ value: 'on', label: 'Active' }, { value: 'off', label: 'Inactive' }];
const COLUMNS = [
  { id: 'title', label: 'Procédure', text: p => p.title },
  { id: 'subject', label: 'Sujet', text: p => p.subject || '', render: p => (p.subject ? <span translate="no">{p.subject}</span> : <span className="text-ink-3">Tous les tickets</span>) },
  { id: 'steps', label: 'Étapes', text: p => String(p.steps.length), sort: p => p.steps.length },
  { id: 'state', label: 'État', text: p => (p.active ? 'Active' : 'Inactive'), render: p => <StateBadge on={p.active} yes="Active" no="Inactive" /> },
];

export default function Procedures() {
  const [list, setList] = useState(null);
  const load = useCallback(() => api.get('/procedures').then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList(false)), []);
  useEffect(() => { load(); }, [load]);
  if (list === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const turn = active => async rows => { await eachRow(rows, p => api.patch(`/procedures/${p.id}`, { active })); load(); };
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-ink-1">Procédures</h1>
          <p className="text-sm text-ink-3 mt-0.5">Les étapes à cocher sur la fiche d'un ticket, pour que chacun traite une demande de la même façon.</p>
        </div>
        <Link to="/procedures/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvelle procédure</Link>
      </div>
      {list === null ? <Loader2 size={18} className="animate-spin text-ink-4" /> : (
        <DataList id="procedures" label="Procédures" rows={list} columns={COLUMNS} href={p => `/procedures/${p.id}`} searchLabel="Chercher une procédure" empty="Aucune procédure pour l'instant."
          filters={[{ id: 'etat', label: 'État', options: STATE, match: (p, v) => !!p.active === (v === 'on') }]}
          actions={[{ id: 'on', label: 'Activer', run: turn(true) }, { id: 'off', label: 'Désactiver', run: turn(false) }]} />
      )}
    </div>
  );
}
