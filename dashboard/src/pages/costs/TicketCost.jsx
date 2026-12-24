import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, ExternalLink } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import { fmtDate } from '../../utils/format';
import { SECONDARY } from '../../components/RecordPage';
import { Loading, Missing } from '../../components/boards/parts';
import { CostHeader, SOURCES, money, span } from '../../components/costs';

// Where the cost of a ticket comes from (v21.4): each person's time, the rate taken among the three
// possible ones, the fixed amount and the costs added. Also used by the trial of the rates (« compact »).
const LEVELS = [['user', 'Personne'], ['team', 'Équipe du ticket'], ['space', 'Espace']];
export function Breakdown({ c, open = true }) {
  const cur = c.currency, card = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
  const line = (label, amount, sub) => <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm"><span className="min-w-0 text-ink-1 wrap-anywhere">{label}{sub && <span className="block text-xs text-ink-3">{sub}</span>}</span><span className="tabular-nums font-semibold text-ink-1">{money(amount, cur)}</span></div>;
  return (
    <div className="space-y-3">
      {c.time.map(t => (
        <section key={t.userId} aria-label={t.userTag} className={`${card} space-y-3`}>
          {line(<strong translate="no">{t.userTag}</strong>, t.cents, <span className="tabular-nums">{`${span(t.seconds)} × ${money(t.rateCents, cur)} de l'heure`}</span>)}
          <div className="text-xs">
            <p className={`font-medium ${t.source === 'none' ? 'text-amber-400' : 'text-ink-2'}`}>{SOURCES[t.source]}</p>
            <ol className="mt-1 flex flex-wrap gap-1.5">{LEVELS.map(([k, label]) => { const used = t.source === k; return (
              <li key={k} className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${used ? 'border-primary/50 bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-3'}`}>{used && <Check size={11} role="img" aria-label="Retenu" />}<span>{label}</span> <span className="tabular-nums">{t.rates[k] === null ? '—' : money(t.rates[k], cur)}</span></li>); })}</ol>
            {open && <p className="mt-1 text-ink-3">Le premier taux trouvé est retenu, dans cet ordre.</p>}
          </div>
          {open && t.entries.length > 0 && <details className="text-xs"><summary className="cursor-pointer py-1 text-ink-3 hover:text-ink-1">{`${t.entries.length} temps noté(s)`}</summary>
            <ul className="divide-y divide-overlay/5">{t.entries.map(e => <li key={e.id} className="flex flex-wrap gap-x-3 py-1.5 text-ink-2"><time>{fmtDate(e.at)}</time><span className="tabular-nums">{span(e.seconds)}</span>{e.running && <span className="text-emerald-400">en cours</span>}<span className="text-ink-3">{e.manual ? 'Ajouté à la main' : 'Chronomètre'}</span>{e.note && <span className="wrap-anywhere" translate="no">{e.note}</span>}</li>)}</ul></details>}
        </section>
      ))}
      {!c.time.length && <p className={`${card} text-sm text-ink-3`}>Aucun temps passé noté sur ce ticket.</p>}
      <section aria-label="Forfait" className={card}>{line('Forfait par ticket', c.fixedCents, c.fixedCents ? 'Le même pour chaque ticket ouvert.' : 'Aucun forfait dans cet espace.')}</section>
      {c.extras.length > 0 && <section aria-label="Frais ajoutés" className={`${card} space-y-2`}><h3 className="text-xs font-semibold text-ink-3">Frais ajoutés</h3>
        {c.extras.map(x => <React.Fragment key={x.id}>{line(<span translate="no">{x.label}</span>, x.amountCents, <>{x.by && <><span translate="no">{x.by}</span>{' · '}</>}<time>{fmtDate(x.createdAt)}</time></>)}</React.Fragment>)}</section>}
      <div className={`${card} bg-overlay/4`}>{line(<strong>Total</strong>, c.totalCents)}</div>
    </div>
  );
}

export default function TicketCost() {
  const { ticketId } = useParams(), { user } = useAuth();
  const [c, setC] = useState(null);
  useEffect(() => { let live = true; setC(null); api.get(`/costs/tickets/${encodeURIComponent(ticketId)}`).then(r => { if (live) setC(Array.isArray(r.data?.time) ? r.data : false); }).catch(() => { if (live) setC(false); }); return () => { live = false; }; }, [ticketId]);
  if (c === null) return <Loading />;
  if (!c) return <Missing to="/couts" back="Revenir au rapport">Ce ticket est introuvable, ou tu n'as pas le droit de le voir.</Missing>;
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-3xl">
      <CostHeader here="" />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-60"><h2 className="text-base font-semibold text-ink-1 wrap-anywhere" translate="no">{`#${ticketId} ${c.ticket?.subject || ''}`}</h2>
          <p className="text-xs text-ink-3">{c.ticket?.team ? <><span>Équipe :</span> <span translate="no">{c.ticket.team}</span></> : 'Sans équipe'}</p></div>
        <Link to={`/tickets/${ticketId}?onglet=travail`} className={SECONDARY}><ExternalLink size={12} aria-hidden="true" />Ouvrir le ticket</Link>
      </div>
      <Breakdown c={c} />
      <p className="text-xs text-ink-3"><span>Les taux d'aujourd'hui s'appliquent aussi au temps passé avant. Un frais s'ajoute ou se retire depuis le ticket.</span>{user?.role === 'fondateur' && <>{' '}<Link to="/couts/taux" className="text-primary-light underline">Changer les taux</Link></>}</p>
    </div>
  );
}
