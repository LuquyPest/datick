import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import api from '../api';
import { SECONDARY } from './RecordPage';
import { DELAYS } from './satisfaction';

// Réglages → Fermeture et satisfaction: what is in place, and the way to the page that sets it (v22.2)
export default function SurveySummary() {
  const [s, setS] = useState(null);
  useEffect(() => { api.get('/surveys/settings').then(r => setS(Array.isArray(r.data?.questions) ? r.data : false)).catch(() => setS(false)); }, []);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="flex-1 min-w-52 min-h-5 text-sm text-ink-2">{s === null ? <Loader2 size={14} className="animate-spin text-ink-4" /> : s && <><span>{s.mode === 'external' ? 'Un lien vers mon outil' : s.questions.length ? `La note, un commentaire et ${s.questions.length} question(s)` : 'La note et un commentaire'}</span> · <span>{DELAYS.find(([v]) => v === s.delayMinutes)?.[1] || `${s.delayMinutes} min après`}</span></>}</p>
      <Link to="/satisfaction/enquete" className={SECONDARY}>Régler l'enquête</Link>
    </div>
  );
}
