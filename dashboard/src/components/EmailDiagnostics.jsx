import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Loader2 } from 'lucide-react';
import api from '../api';
import { uiLocale } from '../i18n';

// Réglages → E-mail → Diagnostic (v12, utils/emailDiagnostics.js): what came in, what went out,
// what failed, with plain checks. Founders only, like the rest of the page.
const LEVEL = {
  ok: { dot: 'bg-emerald-400', text: 'text-emerald-400', label: 'Tout va bien' },
  warn: { dot: 'bg-amber-400', text: 'text-amber-300', label: 'À surveiller' },
  bad: { dot: 'bg-red-400', text: 'text-red-400', label: 'Problème' },
};
const when = d => new Date(d).toLocaleString(uiLocale(), { dateStyle: 'short', timeStyle: 'short' });

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-overlay/8 px-3 py-2">
      <p className="text-[11px] text-ink-4">{label}</p>
      <p className="text-sm font-semibold text-ink-1 tabular-nums">{value}</p>
    </div>
  );
}

export default function EmailDiagnostics() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { setBusy(true); api.get('/email/diagnostics').then(r => setD(r.data)).catch(() => setD(false)).finally(() => setBusy(false)); }, []);
  useEffect(() => { load(); }, [load]);
  if (d === null) return <Loader2 size={14} className="animate-spin text-ink-4" />;
  if (!d) return <p className="text-xs text-ink-4">Diagnostic indisponible.</p>;
  const lv = LEVEL[d.level] || LEVEL.ok;
  const o = d.outbound || {}, i = d.inbound || {};
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 text-xs">
        <span className={`w-2 h-2 rounded-full ${lv.dot}`} aria-hidden="true" />
        <span className={`font-semibold ${lv.text}`}>{lv.label}</span>
        <button type="button" onClick={load} disabled={busy} className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-overlay/8 text-ink-3 hover:text-ink-1 disabled:opacity-50">
          <RefreshCw size={12} className={busy ? 'animate-spin' : ''} aria-hidden="true" />Actualiser
        </button>
      </div>
      <ul className="space-y-1 text-xs">
        {(d.checks || []).map(c => {
          const l = LEVEL[c.level] || LEVEL.ok;
          return (
            <li key={c.key} className="flex flex-wrap items-baseline gap-x-1.5">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 self-center ${l.dot}`} aria-hidden="true" />
              <span className="text-ink-2">{c.label}</span>
              {c.count != null && <span className="text-ink-3 tabular-nums">{`(${c.count})`}</span>}
              {c.at && <span className="text-ink-4">{when(c.at)}</span>}
              {c.detail && <span className="text-ink-4 basis-full pl-3 line-clamp-2" translate="no">{c.detail}</span>}
            </li>
          );
        })}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Reçus (24 h)" value={i.received24h ?? 0} />
        <Stat label="Reçus (7 jours)" value={i.received7d ?? 0} />
        <Stat label="Tickets ouverts par e-mail (7 jours)" value={i.created7d ?? 0} />
        <Stat label="En quarantaine" value={i.quarantineNow ?? 0} />
        <Stat label="Envoyés (24 h)" value={o.sent24h ?? 0} />
        <Stat label="Envoyés (7 jours)" value={o.sent7d ?? 0} />
        <Stat label="Abandonnés (7 jours)" value={o.failed7d ?? 0} />
        <Stat label="En attente d'envoi" value={o.pendingNow ?? 0} />
      </div>
      <p className="text-[11px] text-ink-4">
        {o.lastSentAt ? `Dernier envoi réussi : ${when(o.lastSentAt)}` : 'Aucun envoi réussi enregistré'}
      </p>
      {o.topErrors?.length > 0 && (
        <div className="space-y-0.5">
          <p className="text-[11px] text-ink-3">Erreurs d'envoi les plus fréquentes (7 jours)</p>
          <ul className="text-[11px] text-ink-4 space-y-0.5">
            {o.topErrors.map(e => <li key={e.error} className="flex gap-1.5"><span className="tabular-nums shrink-0">{`${e.count}×`}</span><span className="truncate" translate="no">{e.error}</span></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
