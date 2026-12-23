import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Lock, Plus } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { StateBadge } from '../components/EditorPage';
import { PRIMARY } from '../components/RecordPage';
import SortableList, { moved } from '../components/SortableList';
import { typeLabel } from '../components/TicketField';

// Réglages → Champs personnalisés (v16.4): the fields in the order of the ticket page; each one has its
// page (FieldPage.jsx)
export default function Fields() {
  const [fields, setFields] = useState(null);
  const load = useCallback(() => api.get('/fields', { params: { counts: 1 } }).then(r => setFields(Array.isArray(r.data) ? r.data : [])).catch(() => setFields(false)), []);
  useEffect(() => { load(); }, [load]);
  if (fields === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const move = async (from, to) => {
    const next = moved(fields, from, to);
    setFields(next);
    try { await api.put('/fields/order', { ids: next.map(f => f.id) }); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); load(); }
  };
  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-ink-1">Champs personnalisés</h1>
          <p className="text-sm text-ink-3 mt-0.5">Les informations ajoutées aux tickets, demandées à l'ouverture puis tenues à jour par l'équipe. Leur ordre ici est celui de la fiche du ticket.</p>
        </div>
        <Link to="/reglages/champs/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau champ</Link>
      </div>
      {fields === null ? <Loader2 size={18} className="animate-spin text-ink-4" /> : fields.length === 0 ? <p className="rounded-2xl border border-overlay/6 bg-surface-card p-8 text-center text-sm text-ink-3">Aucun champ pour l'instant.</p> : (
        <SortableList items={fields} keyOf={f => f.id} nameOf={f => f.label} onMove={move} label="Champs personnalisés">
          {f => (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
              <span className="flex-1 min-w-44">
                <Link to={`/reglages/champs/${f.id}`} translate="no" className="text-sm font-medium text-ink-1 hover:text-primary-light hover:underline">{f.label}</Link>
                {f.view_access !== 'all' && <span className="ml-1.5 text-amber-400" title="Visible par une partie de l'équipe"><Lock size={11} className="inline" aria-hidden="true" /><span className="sr-only">Visible par une partie de l'équipe</span></span>}
                <span className="block text-xs text-ink-3"><span>{typeLabel(f.type)}</span>{' · '}{f.subject ? <span translate="no">{f.subject}</span> : <span>Tous les sujets</span>}{f.required && <>{' · '}<span>Obligatoire</span></>}</span>
              </span>
              <span className="text-xs text-ink-3 tabular-nums">{`${f.tickets ?? 0} ticket(s)`}</span>
              <StateBadge on={f.active} yes="Actif" no="Inactif" />
            </div>
          )}
        </SortableList>
      )}
    </div>
  );
}
