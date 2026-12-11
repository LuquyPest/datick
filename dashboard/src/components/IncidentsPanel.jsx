import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Megaphone } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';

const STATES = { investigating: 'Recherche en cours', identified: 'Cause identifiée', monitoring: 'Correctif en surveillance', resolved: 'Résolu' };

// Fiche ticket → Incidents (v12, ROADMAP 3.2): the incidents it is linked to, their state and last
// update; « Paramètres » links it to an incident in progress
export default function IncidentsPanel({ ticketId, panelCard, canLink }) {
  const [list, setList] = useState(null);
  const [active, setActive] = useState([]);
  const load = () => api.get(`/incidents/of-ticket/${ticketId}`).then(r => setList(Array.isArray(r.data) ? r.data : null)).catch(() => setList(null));
  useEffect(() => { load(); }, [ticketId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (canLink) api.get('/incidents', { params: { active: 1 } }).then(r => setActive(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, [canLink]);
  if (!list) return null;
  const choices = active.filter(i => !list.some(x => x.id === i.id));
  if (!list.length && !(canLink && choices.length)) return null;
  const linkTo = async id => { try { await api.post(`/incidents/${id}/tickets`, { ticketId }); toast.success('Ticket lié à l\'incident'); load(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  return (
    <div className={panelCard}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-4 mb-2 inline-flex items-center gap-1.5"><Megaphone size={12} aria-hidden="true" />Incidents</p>
      {list.map(i => (
        <div key={i.id} className="text-xs space-y-1 mb-2">
          <Link to={`/incidents?incident=${i.id}`} className="text-ink-1 hover:underline">{i.title}</Link> <span className="text-ink-4">{`· ${STATES[i.state] || i.state}`}</span>
          {i.lastUpdate && <div className="rounded-lg bg-overlay/4 p-2 text-ink-2"><p className="text-[11px] text-ink-4">{`Dernière mise à jour · ${fmtDate(i.lastUpdateAt)}`}</p><p className="whitespace-pre-wrap">{i.lastUpdate}</p></div>}
        </div>
      ))}
      {canLink && choices.length > 0 && (
        <select value="" onChange={e => e.target.value && linkTo(Number(e.target.value))} aria-label="Lier à un incident en cours" className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1 text-xs">
          <option value="">Lier à un incident en cours…</option>{choices.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
        </select>
      )}
    </div>
  );
}
