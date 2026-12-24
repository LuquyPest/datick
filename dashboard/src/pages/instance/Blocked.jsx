import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Loader2, Unlock } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { SECONDARY } from '../../components/RecordPage';
import { fmtDate } from '../../utils/format';

// Remaining time until a block expires, e.g. "12 min" / "45 s".
function remaining(date) {
  const ms = new Date(date).getTime() - Date.now();
  if (ms <= 0) return 'expiré';
  return ms >= 60000 ? `${Math.ceil(ms / 60000)} min` : `${Math.ceil(ms / 1000)} s`;
}
const fmt = d => fmtDate(d, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
// What each limit protects (web/rateLimiters.js), and what a block usually means
const LIMITS = {
  auth: ['Connexion', 'Protège les mots de passe : trop d\'essais depuis une même adresse. Souvent quelqu\'un qui a oublié le sien, ou plusieurs personnes derrière la même box.'],
  api: ['Requêtes', 'Protège le serveur : trop de pages ou d\'appels d\'API en une minute. Souvent un script, ou une équipe derrière une seule adresse.'],
};

export default function Blocked() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = useCallback(() => {
    api.get('/instance/blocked')
      .then(r => setData(r.data))
      .catch(err => { toast.error(err.response?.data?.error || 'Erreur chargement'); setData(d => d || { failed: true, ips: [] }); });
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  const unblockIp = async b => {
    setBusy(`${b.limiter}:${b.key}`);
    try { await api.post('/instance/blocked/ips/unblock', { limiter: b.limiter, key: b.key }); toast.success(`${b.ip} débloquée`); load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(null);
  };
  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-4xl">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ink-1">Blocages</h1>
          <p className="text-sm text-ink-3">Les adresses IP arrêtées par une limite. Chacune se débloque seule ; débloque-la avant si tu sais qui c'est.</p>
        </div>
        <button type="button" onClick={load} className="p-2 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/5" title="Actualiser" aria-label="Actualiser"><RefreshCw size={15} /></button>
      </div>
      {data === null ? <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-ink-3" /></div> : data.failed ? <p role="alert" className="text-sm text-ink-3">Indisponible.</p>
        : Object.entries(LIMITS).map(([id, [title, why]]) => {
          const ips = data.ips.filter(b => (LIMITS[b.limiter] ? b.limiter : 'api') === id);
          return (
            <section key={id} className="rounded-2xl border border-overlay/8 bg-surface-card overflow-hidden" aria-labelledby={`limite-${id}`}>
              <div className="px-5 py-4 border-b border-overlay/6"><h2 id={`limite-${id}`} className="text-sm font-semibold text-ink-1"><span>{title}</span> <span className="text-ink-3 font-normal tabular-nums">({ips.length})</span></h2><p className="text-xs text-ink-3">{why}</p></div>
              {ips.length === 0 ? <p className="px-5 py-5 text-sm text-ink-3">Aucune adresse bloquée</p> : (
                <ul className="divide-y divide-overlay/5">
                  {ips.map(b => (
                    <li key={`${b.limiter}:${b.key}`} className="px-5 py-3 flex flex-wrap items-center gap-3">
                      <div className="flex-1 min-w-48 text-xs text-ink-3">
                        <p className="text-sm text-ink-1 font-mono wrap-anywhere" translate="no">{b.ip}</p>
                        <p><span>{`${b.hits} refus depuis le ${fmt(b.since)}`}</span> · <span>{`déblocage automatique dans ${remaining(b.resetAt)}`}</span></p>
                        <p><span>{b.limiterLabel}</span> · <span>Dernière requête refusée</span> : <code translate="no" className="wrap-anywhere">{b.path}</code></p>
                      </div>
                      <button type="button" onClick={() => unblockIp(b)} disabled={busy === `${b.limiter}:${b.key}`} aria-label={`Débloquer ${b.ip}`} className={SECONDARY}>{busy === `${b.limiter}:${b.key}` ? <Loader2 size={12} className="animate-spin" /> : <Unlock size={12} aria-hidden="true" />}Débloquer</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
    </div>
  );
}
