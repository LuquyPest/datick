import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import api from '../../api';
import Badge from '../Badge';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useSSE } from '../../hooks/useSSE';
import { fmtDate } from '../../utils/format';
import { CARD, Choice, LINE } from './shared';

// v21: « Ce qui a bougé »: what the others did on my tickets (utils/myDay.js), or the last tickets of the
// space (mine for a support member), as before
const SHORT = 6;
const at = d => <time className="shrink-0 pt-0.5 text-[11px] text-ink-3 tabular-nums">{fmtDate(d, { dateStyle: 'short', timeStyle: 'short' })}</time>;
const said = w => (w.kind === 'message' ? `${w.n} message(s) reçu(s)` : w.kind === 'reply' ? `${w.n} réponse(s) envoyée(s)` : w.kind === 'note' ? `${w.n} note(s) interne(s)` : w.label);

function Move({ t }) {
  return (
    <Link to={`/tickets/${t.id}`} className={LINE}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-1 wrap-anywhere"><span className="text-ink-3 tabular-nums">{`#${t.id}`}</span> {t.subject ? <span translate="no">{t.subject}</span> : <span>Sans sujet</span>}</span>
        <span className="flex flex-wrap gap-x-2.5 text-[11px] text-ink-3">
          {t.what.map((w, i) => <span key={i} className="min-w-0 wrap-anywhere"><span className="text-ink-2">{said(w)}</span>{w.kind === 'event' && w.n > 1 && <span>{` ×${w.n}`}</span>}{w.auto ? <> · <span>automatique</span></> : w.actor && <> · <span translate="no">{w.actor}</span></>}</span>)}
          {t.more > 0 && <span>{`et ${t.more} de plus`}</span>}
        </span>
      </span>
      {at(t.at)}
    </Link>
  );
}

function Recent({ t }) {
  return (
    <Link to={`/tickets/${t.id}`} className={LINE}>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-1 wrap-anywhere"><span className="text-ink-3 tabular-nums">{`#${t.id}`}</span> {t.subject ? <span translate="no">{t.subject}</span> : <span>Sans sujet</span>}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3"><span translate="no" className="min-w-0 wrap-anywhere">{t.owner_tag}</span>{t.priority && t.priority !== 'normal' && <span className={t.priority === 'urgent' ? 'font-semibold text-red-400' : 'text-sky-400'}>{t.priority === 'urgent' ? 'Urgent' : 'Faible'}</span>}</span>
      </span>
      <Badge label={t.status} variant={t.status} />
    </Link>
  );
}

export default function Moves() {
  const [view, setView] = useState('moves'), [status, setStatus] = useState(''), [all, setAll] = useState(false);
  const [moves, setMoves] = useState(null), [recent, setRecent] = useState(null);
  const last = useRef(0);
  const load = useCallback(() => {
    const n = ++last.current; // the answer to an older choice never replaces a newer one
    if (view === 'moves') api.get('/dashboard/moves').then(r => { if (n === last.current) setMoves(Array.isArray(r.data?.items) ? r.data : { days: 3, total: 0, items: [] }); }).catch(() => { if (n === last.current) setMoves(m => m || false); });
    else api.get('/dashboard/recent', { params: status ? { status } : {} }).then(r => { if (n === last.current) setRecent(Array.isArray(r.data) ? r.data : []); }).catch(() => { if (n === last.current) setRecent(x => x || false); });
  }, [view, status]);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 60000);
  const timer = useRef(null);
  const soon = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 1500); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useSSE({ ticket: soon, note: soon, new_ticket: soon, assigned: soon });

  const d = view === 'moves' ? moves : recent, list = d && (view === 'moves' ? d.items : d);
  return (
    <section aria-labelledby="a-bouge" data-home="moves" className={`${CARD} p-2`}>
      <div className="flex flex-wrap items-center gap-2 px-2 pt-1.5 pb-1">
        <Activity size={16} className="text-primary-light" aria-hidden="true" />
        <h2 id="a-bouge" className="text-sm font-semibold text-ink-1">Ce qui a bougé</h2>
        <span className="ml-auto"><Choice label="Ce qui est affiché" value={view} onChange={v => { setView(v); setAll(false); }} options={[['moves', 'Mes tickets'], ['recent', 'Derniers tickets']]} /></span>
      </div>
      {view === 'recent' && <div className="px-2 py-1"><Choice label="Statut" value={status} onChange={setStatus} options={[['', 'Tous'], ['open', 'Ouverts'], ['closed', 'Fermés']]} /></div>}
      {view === 'moves' && moves && <p className="px-3 pb-1 text-[11px] text-ink-3">{`Par les autres, sur les tickets que tu as ou que tu suis, depuis ${moves.days} jours.`}</p>}
      {d === null ? <div className="mx-2 my-3 h-10 rounded-xl shimmer bg-surface-hover" /> : d === false ? <p className="px-3 py-3 text-sm text-ink-3">Indisponible pour l'instant.</p>
        : !list.length ? <p className="px-3 py-2 text-sm text-ink-2">{view === 'moves' ? 'Rien n\'a bougé sur tes tickets.' : 'Aucun ticket récent'}</p>
          : <ul>{list.slice(0, all ? undefined : SHORT).map(t => <li key={t.id}>{view === 'moves' ? <Move t={t} /> : <Recent t={t} />}</li>)}</ul>}
      {list?.length > SHORT && <p className="px-3 pt-1 pb-1.5 text-xs"><button type="button" aria-expanded={all} onClick={() => setAll(a => !a)} className="text-primary-light hover:underline">{all ? 'Réduire' : `Afficher ${list.length - SHORT} de plus`}</button></p>}
    </section>
  );
}
