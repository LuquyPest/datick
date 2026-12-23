import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Plus, Repeat } from 'lucide-react';
import api from '../api';
import { fmtDate } from '../utils/format';
import DataList, { eachRow } from './DataList';
import { StateBadge } from './EditorPage';
import { PRIMARY } from './RecordPage';

// Réglages → Catalogue → Tickets récurrents (v5.3, utils/recurring.js). v16.4: a list; each one has its
// page (pages/RecurringPage.jsx)
export const FREQ = [['daily', 'Chaque jour'], ['weekdays', 'Les jours ouvrés (lun.–ven.)'], ['weekly', 'Chaque semaine'], ['monthly', 'Chaque mois']];
export const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const freq = r => FREQ.find(([v]) => v === r.frequency)?.[1] || '';
const day = r => (r.frequency === 'weekly' ? DAYS[r.weekday] : r.frequency === 'monthly' ? `Le ${r.monthday}` : '');
const next = r => (r.active && r.nextRunAt ? fmtDate(r.nextRunAt, { dateStyle: 'medium', timeStyle: 'short' }) : '');
const STATE = [{ value: 'on', label: 'Active' }, { value: 'off', label: 'Inactive' }];
const COLUMNS = [
  { id: 'name', label: 'Récurrence', text: r => r.name },
  { id: 'when', label: 'Périodicité', text: r => [freq(r), day(r), r.time].filter(Boolean).join(' '), render: r => <><span>{freq(r)}</span>{day(r) && <>{' · '}<span>{day(r)}</span></>}{' · '}<span className="tabular-nums">{r.time}</span></> },
  { id: 'next', label: 'Prochaine ouverture', text: next, sort: r => (r.active && r.nextRunAt ? new Date(r.nextRunAt).getTime() : Infinity), render: r => next(r) || '—' },
  { id: 'last', label: 'Dernier ticket', text: r => (r.lastTicketId ? `#${r.lastTicketId}` : ''), sort: r => r.lastTicketId || 0, render: r => (r.lastTicketId ? <Link to={`/tickets/${r.lastTicketId}`} className="text-primary-light hover:underline">{`#${r.lastTicketId}`}</Link> : '—') },
  { id: 'state', label: 'État', text: r => (r.active ? 'Active' : 'Inactive'), render: r => <StateBadge on={r.active} yes="Active" no="Inactive" /> },
];

export default function RecurringEditor() {
  const [list, setList] = useState(null);
  const load = useCallback(() => api.get('/recurring').then(r => setList(r.data.recurring)).catch(() => setList(false)), []);
  useEffect(() => { load(); }, [load]);
  if (list === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const turn = active => async rows => { await eachRow(rows, r => api.put(`/recurring/${r.id}`, { ...r, active })); load(); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <p className="flex-1 min-w-60 text-sm text-ink-3 inline-flex items-start gap-2"><Repeat size={16} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
          <span>Des tickets ouverts tout seuls selon une périodicité (« contrôle des sauvegardes, chaque lundi à 9 h »). Ils viennent de « Ticket récurrent » : personne n'est prévenu par message, le staff les traite comme les autres.</span>
        </p>
        <Link to="/reglages/recurrents/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau ticket récurrent</Link>
      </div>
      {list === null ? <Loader2 size={16} className="animate-spin text-ink-4" /> : (
        <DataList id="recurring" label="Tickets récurrents" rows={list} columns={COLUMNS} href={r => `/reglages/recurrents/${r.id}`} searchLabel="Chercher une récurrence" empty="Aucun ticket récurrent pour l'instant."
          filters={[{ id: 'etat', label: 'État', options: STATE, match: (r, v) => !!r.active === (v === 'on') }]}
          actions={[{ id: 'on', label: 'Activer', run: turn(true) }, { id: 'off', label: 'Désactiver', run: turn(false) }]} />
      )}
    </div>
  );
}
