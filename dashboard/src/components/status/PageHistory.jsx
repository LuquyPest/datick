import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { SECONDARY } from '../RecordPage';
import { Pill } from '../StageTrack';
import { KIND } from './Sent';
import { STATE_TONES, STATUS_LABELS, when } from './words';

// Everything that happened on the page (v23.3): states, maintenances, sendings
const STEP = { created: 'Maintenance préparée', edited: 'Maintenance modifiée', planned: 'Maintenance annoncée', reminded: 'Rappel de maintenance', started: 'Maintenance commencée', done: 'Maintenance terminée', cancelled: 'Maintenance annulée' };
const SOURCE = { incident: 'par l\'incident', maintenance: 'par la maintenance' };
export default function PageHistory({ seen }) {
  const [d, setD] = useState(null), [busy, setBusy] = useState(false);
  const read = async before => {
    setBusy(true);
    try { const r = (await api.get('/status-page/history', { params: before ? { before } : {} })).data; setD(x => ({ more: r.more, items: before && x ? [...x.items, ...r.items.filter(i => !x.items.some(y => y.key === i.key))] : r.items || [] })); }
    catch { setD(x => x || { items: [], more: false }); } finally { setBusy(false); }
  };
  useEffect(() => { read(); }, [seen]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />;
  return (
    <div className="space-y-3">
      {!d.items.length && <p className="text-sm text-ink-3">Rien pour l'instant.</p>}
      <ol className="divide-y divide-overlay/6 text-xs">{d.items.map(i => (
        <li key={i.key} className="space-y-0.5 py-2">
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ink-1 wrap-anywhere">
            {i.what === 'state' ? <><span className="min-w-0 wrap-anywhere" translate="no">{i.component}</span><Pill tone={STATE_TONES[i.status]}>{STATUS_LABELS[i.status]}</Pill>{i.title && <span className="min-w-0 text-ink-2"><span>{SOURCE[i.source]}</span> {i.source === 'incident' ? <Link to={`/incidents/${i.sourceId}`} className="text-primary-light underline wrap-anywhere" translate="no">{i.title}</Link> : <span className="wrap-anywhere" translate="no">{i.title}</span>}</span>}</>
              : <><span>{i.what === 'sent' ? 'E-mail aux abonnés' : STEP[i.kind] || i.kind}</span>{i.what === 'sent' && <span className="text-ink-2">{KIND[i.kind] || i.kind}</span>}<span className="min-w-0 text-ink-2 wrap-anywhere" translate="no">{i.title}</span>{i.what === 'sent' && <span className="text-ink-3">{`${i.recipients} abonné(s) concerné(s)`}</span>}</>}
          </p>
          <p className="text-ink-3"><time>{fmtDate(i.at, when)}</time>{i.by ? <> · <span translate="no">{i.by}</span></> : i.what !== 'state' || i.source === 'maintenance' ? <> · <span>tout seul</span></> : null}</p>
        </li>))}</ol>
      {d.more && <button type="button" disabled={busy} onClick={() => read(d.items.at(-1).at)} className={SECONDARY}>{busy && <Loader2 size={12} className="animate-spin" />}Voir la suite</button>}
    </div>
  );
}
