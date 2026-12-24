import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Bot, Loader2, MessageSquare, PenLine, UserRound } from 'lucide-react';
import api from '../../api';
import { SECONDARY } from '../../components/RecordPage';
import { useSSE } from '../../hooks/useSSE';
import { byDay } from '../../utils/days';
import { fmtDate } from '../../utils/format';

// « Historique » tab (v20, utils/ticketJournal.js): day by day, who did what, and what it was before
const KINDS = [['', 'Tout'], ['exchange', 'Échanges'], ['change', 'Changements'], ['people', 'Personnes'], ['auto', 'Automatismes']];
const ICONS = { exchange: MessageSquare, change: PenLine, people: UserRound, auto: Bot };
const Value = ({ v }) => <span translate={v.own ? 'no' : undefined} className="font-medium text-ink-1 wrap-anywhere">{v.text}</span>;

export default function JournalTab({ ticket, tabCard }) {
  const [kind, setKind] = useState(''), [data, setData] = useState(null), [busy, setBusy] = useState(false);
  const read = useCallback(before => api.get(`/tickets/${ticket.id}/journal`, { params: { ...(kind ? { kind } : {}), ...(before ? { before } : {}) } }).then(r => ({ entries: r.data?.entries || [], more: !!r.data?.more })), [ticket.id, kind]);
  useEffect(() => { let live = true; setData(null); read().then(d => { if (live) setData(d); }).catch(() => { if (live) setData(false); }); return () => { live = false; }; }, [read]);
  // Something new while the tab is open: the first page is read again, what was unfolded stays below
  const refresh = () => read().then(d => setData(cur => (cur ? { entries: [...d.entries, ...cur.entries.filter(e => e.id < (d.entries.at(-1)?.id || 0))], more: cur.more } : d))).catch(() => {});
  useSSE({ ticket: d => { if (d.id === ticket.id) refresh(); }, note: d => { if (d.ticketId === ticket.id) refresh(); } });
  const older = async () => { setBusy(true); await read(data.entries.at(-1).id).then(d => setData(cur => ({ entries: [...cur.entries, ...d.entries], more: d.more }))).catch(() => {}); setBusy(false); };
  return (
    <div role="tabpanel" id="panel-historique" aria-labelledby="tab-historique" className="space-y-4 max-w-3xl">
      <div role="group" aria-label="Ce qui est montré" className="flex flex-wrap gap-1.5">
        {KINDS.map(([k, label]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${kind === k ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>)}
      </div>
      {data === null && <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" />}
      {data === false && <p role="alert" className="text-sm text-ink-3">L'historique n'a pas pu être lu.</p>}
      {data && !data.entries.length && <p className="text-sm text-ink-3">Rien à montrer ici pour l'instant.</p>}
      {data && byDay(data.entries, e => e.at).map(day => (
        <section key={day.key} className="space-y-2">
          <h3 className="text-xs font-semibold text-ink-3 first-letter:uppercase">{day.label}</h3>
          <ol className={`${tabCard} py-1! divide-y divide-overlay/5`}>
            {day.items.map(e => {
              const Icon = ICONS[e.kind] || PenLine;
              return (
                <li key={e.id} data-journal={e.action} className="flex items-start gap-3 py-2.5 text-xs">
                  <Icon size={14} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-ink-2"><span>{e.label}</span>
                      {e.from && <Value v={e.from} />}
                      {e.from && e.to && <><ArrowRight size={11} className="shrink-0 text-ink-3" aria-hidden="true" /><span className="sr-only">devient</span></>}
                      {e.to && <Value v={e.to} />}
                      {e.until && <span className="font-medium text-ink-1">{fmtDate(e.until, { dateStyle: 'medium', timeStyle: 'short' })}</span>}
                    </p>
                    <p className="text-ink-3">{e.auto && !e.rule && <span className="mr-1">Automatique ·</span>}<span translate={e.auto ? undefined : 'no'}>{e.actor}</span>{e.rule && <>{' · '}<span>par la règle</span>{' '}<span translate="no">{e.rule}</span></>}</p>
                  </div>
                  <time dateTime={new Date(e.at).toISOString()} className="shrink-0 text-ink-3 tabular-nums">{fmtDate(e.at, { hour: '2-digit', minute: '2-digit' })}</time>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {data?.more && <button type="button" onClick={older} disabled={busy} className={SECONDARY}>{busy && <Loader2 size={12} className="animate-spin" />}Voir plus ancien</button>}
    </div>
  );
}
