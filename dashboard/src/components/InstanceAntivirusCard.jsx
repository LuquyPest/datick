import React, { useEffect, useState } from 'react';
import { ShieldCheck, Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';

// Instance → Santé (v9): ClamAV, which scans every file Datick keeps (utils/antivirus.js). Set in
// .env (CLAMAV_HOST…), so the card only shows its state and tests it with the EICAR file
export default function InstanceAntivirusCard() {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.get('/instance/antivirus').then(r => setS(r.data)).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!s || typeof s.enabled !== 'boolean') return null;
  const test = async () => {
    setBusy(true);
    try { const { data } = await api.post('/instance/antivirus/test'); toast.success(`Fichier de test détecté (${data.signature})`); load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <div className="glass-dark rounded-2xl border border-overlay/8 px-5 py-4 space-y-3">
      <div>
        <p className="text-sm font-semibold text-ink-1 inline-flex items-center gap-2"><ShieldCheck size={14} aria-hidden="true" />Antivirus{' '}
          {!s.enabled ? <span className="text-ink-4 text-xs">· désactivé</span> : s.reachable ? <span className="text-emerald-400 text-xs">· actif</span> : <span className="text-red-400 text-xs">· injoignable</span>}
        </p>
        <p className="text-xs text-ink-3 mt-0.5">ClamAV analyse chaque fichier que Datick garde : pièces jointes des e-mails, fichiers de l'espace membre et du widget, images de la base de connaissances. Il se règle dans le fichier .env (CLAMAV_HOST) ou avec la variante docker-compose.clamav.yml.</p>
      </div>
      {s.enabled && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
          <dt className="text-ink-4">Version</dt><dd className="text-ink-2 col-span-1 sm:col-span-3 break-all" translate="no">{s.version || s.versionError || '—'}</dd>
          <dt className="text-ink-4">Fichiers analysés</dt><dd className="text-ink-2">{s.scanned}</dd>
          <dt className="text-ink-4">Infectés</dt><dd className={s.infected ? 'text-red-400' : 'text-ink-2'}>{s.infected}</dd>
          <dt className="text-ink-4">Erreurs</dt><dd className="text-ink-2">{s.errors}</dd>
          <dt className="text-ink-4">Si ClamAV ne répond pas</dt><dd className="text-ink-2">{s.failClosed ? 'Fichier refusé' : 'Fichier gardé'}</dd>
          {s.lastError && <><dt className="text-ink-4">Dernière erreur</dt><dd className="text-ink-2 col-span-1 sm:col-span-3">{fmtDate(s.lastErrorAt)} — <span translate="no">{s.lastError}</span></dd></>}
        </dl>
      )}
      {s.enabled && (
        <button onClick={test} disabled={busy} className="px-3 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:bg-overlay/4 disabled:opacity-50 inline-flex items-center gap-1.5">
          {busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Tester
        </button>
      )}
    </div>
  );
}
