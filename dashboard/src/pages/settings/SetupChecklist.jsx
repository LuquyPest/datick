import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, ArrowRight } from 'lucide-react';
import api from '../../api';

// Réglages → Mise en route (v11): what is set and what is left, from the real state of the space
export default function SetupChecklist() {
  const [s, setS] = useState(null);
  useEffect(() => { api.get('/config/setup-status').then(r => setS(r.data)).catch(() => setS(false)); }, []);
  if (!s || !Array.isArray(s.items)) return null;
  return (
    <div className="space-y-3">
      <div className="h-2 rounded-full bg-overlay/6 overflow-hidden" role="progressbar" aria-label="Mise en route" aria-valuemin={0} aria-valuemax={s.total} aria-valuenow={s.done}>
        <div className="h-full bg-primary" style={{ width: `${s.total ? Math.round(s.done / s.total * 100) : 0}%` }} />
      </div>
      <p className="text-xs text-ink-3">{`${s.done} sur ${s.total}`}</p>
      <ul className="space-y-1.5">
        {s.items.map(i => (
          <li key={i.id}>
            <Link to={`/reglages/${i.page}`} className="flex items-center justify-between gap-3 rounded-xl border border-overlay/6 px-3 py-2 hover:bg-overlay/4">
              <span className="inline-flex items-center gap-2 text-sm text-ink-1">
                {i.done ? <CheckCircle2 size={16} className="text-emerald-400" aria-label="Fait" role="img" /> : <Circle size={16} className="text-ink-4" aria-label="À faire" role="img" />}
                <span>{i.label}</span>
              </span>
              <ArrowRight size={14} className="text-ink-4" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
