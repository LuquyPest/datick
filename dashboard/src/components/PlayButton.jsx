import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Play } from 'lucide-react';
import { useAuth } from '../App';
import { startPlay } from '../utils/playQueue';

// « Traiter à la suite » (v15.2). quiet: beside another main button. load: () => Promise<ids>, the list as it is now
export default function PlayButton({ load, label, custom, back, openOnly = true, disabled = false, compact = false, quiet = false, hint }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await startPlay({ user, navigate, ids: await load(), label, custom, back, openOnly }); } catch { /* said by load */ } finally { setBusy(false); }
  };
  return (
    <button type="button" onClick={go} disabled={disabled || busy} title={hint || 'Ouvrir ces tickets l\'un après l\'autre'}
      className={`inline-flex items-center gap-1.5 rounded-lg font-semibold disabled:opacity-40 transition-colors ${compact
        ? 'px-2 py-1 text-[11px] text-primary-light hover:bg-primary/10' : quiet ? 'px-3 py-1.5 text-xs border border-primary/40 text-primary-light hover:bg-primary/10' : 'px-3 py-2 text-xs bg-primary text-white hover:bg-primary-light'}`}>
      {busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Play size={compact ? 11 : 13} aria-hidden="true" />}Traiter à la suite
    </button>
  );
}
