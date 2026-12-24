import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Monitor } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { ask } from '../../utils/ask';
import { fmtDate } from '../../utils/format';

// Profil → Sécurité → Sessions actives: the devices signed in, each closed at once
export default function Sessions({ onChange }) {
  const [sessions, setSessions]           = useState([]);
  const [sessionsLoading, setSessionsL]   = useState(false);
  const [revokingAll, setRevokingAll]     = useState(false);

  const loadSessions = useCallback(() => {
    setSessionsL(true);
    api.get('/sessions').then(r => setSessions(Array.isArray(r.data) ? r.data : [])).catch(() => {}).finally(() => setSessionsL(false));
  }, []);

  const revokeSession = async (sessionId) => {
    try {
      await api.delete(`/sessions/${sessionId}`);
      setSessions(prev => prev.filter(s => s.sessionId !== sessionId));
      onChange?.();
      toast.success('Session révoquée');
    } catch { toast.error('Erreur révocation'); }
  };

  const revokeAll = async () => {
    if (!await ask('Fermer toutes tes autres sessions ? Ces appareils devront se reconnecter.', 'Fermer les sessions')) return;
    setRevokingAll(true);
    try {
      const r = await api.delete('/sessions');
      setSessions(prev => prev.filter(s => s.isCurrent));
      onChange?.();
      toast.success(`${r.data.revoked} session(s) révoquée(s)`);
    } catch { toast.error('Erreur'); }
    setRevokingAll(false);
  };
  useEffect(() => { loadSessions(); }, [loadSessions]);

  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-3">Les appareils connectés à ton compte. Révoque ceux que tu ne reconnais pas, puis change ton mot de passe.</p>
      {sessionsLoading && (
        <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-primary-light" /></div>
      )}
      {!sessionsLoading && sessions.map(s => (
        <div key={s.sessionId}
          className="flex items-center gap-3 p-3 rounded-xl bg-overlay/3 border border-overlay/6">
          <Monitor size={15} className="text-ink-4 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium text-ink-1 truncate">{(s.device || 'Navigateur inconnu').split(' sur ').map((x, i) => <React.Fragment key={x}>{i > 0 && ' · '}<span>{x}</span></React.Fragment>)}</p>
              {s.isCurrent && (
                <span className="shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                  Session actuelle
                </span>
              )}
            </div>
            <p className="text-[11px] text-ink-3 mt-0.5"><span>Dernière activité</span> <span>{fmtDate(s.lastSeenAt)}</span> · <span>{s.ip}</span></p>
          </div>
          {!s.isCurrent && (
            <button type="button" onClick={() => revokeSession(s.sessionId)}
              className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-red-400 hover:border-red-500/30 transition-colors">
              <span>Révoquer</span><span className="sr-only">{` ${(s.device || 'Navigateur inconnu').replace(' sur ', ' · ')}`}</span>
            </button>
          )}
        </div>
      ))}
      {!sessionsLoading && sessions.filter(s => !s.isCurrent).length > 0 && (
        <button onClick={revokeAll} disabled={revokingAll}
          className="px-3 py-1.5 rounded-lg text-xs font-medium border border-red-500/30 text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50">
          {revokingAll ? 'Révocation…' : 'Révoquer toutes les autres'}
        </button>
      )}
    </div>
  );
}
