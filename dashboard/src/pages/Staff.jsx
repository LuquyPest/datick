import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../App';
import { COMPARED, FIGURES, Figure, PeriodPicker } from '../components/TeamFigures';

// /staff — one's own figures. v16.3: those of the team are in Équipe → Statistiques, where the
// address leads the founders (the page and the tab showed the same thing)
export default function Staff() {
  const { user } = useAuth(), founder = user?.role === 'fondateur';
  const [period, setPeriod] = useState('month'), [row, setRow] = useState(null);
  useEffect(() => {
    if (founder) return undefined;
    let on = true;
    setRow(null);
    api.get('/staff', { params: period === 'all' ? {} : { period } }).then(r => on && setRow((Array.isArray(r.data) ? r.data : []).find(x => x.admin_id === user?.id) || {})).catch(() => on && setRow(false));
    return () => { on = false; };
  }, [period, founder, user?.id]);
  if (founder) return <Navigate to="/reglages/equipe?tab=stats" replace />;
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Mes stats</h1>
        <p className="text-sm text-ink-3 mt-0.5">Tes chiffres, que toi et les fondateurs voyez.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3"><PeriodPicker value={period} onChange={setPeriod} /><p className="text-xs text-ink-3">{COMPARED[period]}</p></div>
      {row === null ? <Loader2 size={18} className="animate-spin text-ink-4" /> : row === false ? <p className="text-sm text-ink-3">Indisponible.</p> : !row.admin_id ? <p className="text-sm text-ink-3">Aucune activité sur cette période.</p> : (
        <dl className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {FIGURES.map(f => <div key={f.id} className="bg-surface-card border border-overlay/6 rounded-2xl p-4"><dt className="text-xs text-ink-3">{f.label}</dt><dd className="mt-1 text-xl font-semibold"><Figure f={f} row={row} /></dd></div>)}
        </dl>
      )}
      <p className="text-sm"><Link to="/activite" className="text-primary-light hover:underline">Mon activité en détail</Link></p>
    </div>
  );
}
