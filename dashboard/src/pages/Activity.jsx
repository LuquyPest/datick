import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Clock, HandHelping, Inbox, MessageSquare, Star, Ticket, Timer, TrendingUp, Trophy } from 'lucide-react';
import api from '../api';
import { DayByDay, LastTickets, Reviews, Trend } from '../components/activity/Details';
import Goal from '../components/activity/Goal';
import Folds from '../components/Fold';
import { Choice } from '../components/home/shared';
import { COMPARED, Delta } from '../components/TeamFigures';
import { fmtSeconds } from '../utils/duration';

// v21: the one page of one's own figures (utils/myActivity.js): the period, the one before it, the team, the
// target of the month. It holds what « Mes stats » (/staff) showed. Period and open part are in the address.
const PERIODS = [['7', '7 jours'], ['30', '30 jours'], ['90', '90 jours'], ['month', 'Ce mois-ci'], ['last', 'Le mois dernier'], ['all', 'Depuis le début']];
const compared = p => COMPARED[p] || `Comparé aux ${p} jours d'avant.`;
const plain = String, stars = v => `${Math.round(v * 100) / 100}`;

function Tile({ icon: Icon, label, now, before, show = plain, lower = false, lines = [] }) {
  const none = now === null || now === undefined;
  return (
    <div className="min-w-0 rounded-2xl border border-overlay/6 bg-surface-card p-4">
      <dt className="flex items-center gap-2 text-xs text-ink-3"><Icon size={13} className="shrink-0 text-primary-light" aria-hidden="true" /><span className="min-w-0 wrap-anywhere">{label}</span></dt>
      <dd className="mt-2 flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-bold text-ink-1 tabular-nums">{none ? '—' : show(now)}</span><Delta now={now} before={before} show={show} lower={lower} /></dd>
      {lines.filter(Boolean).map(l => <dd key={l} className="mt-1 text-[11px] text-ink-3">{l}</dd>)}
    </div>
  );
}

export default function Activity() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('periode'), period = PERIODS.some(([v]) => v === asked) ? asked : '30';
  const open = params.has('vue') ? params.get('vue') : 'evolution';
  const put = (k, v) => setParams(p => { const n = new URLSearchParams(p); n.set(k, v); return n; }, { replace: true });
  const [data, setData] = useState(null), [busy, setBusy] = useState(false);
  const last = useRef(0);
  useEffect(() => {
    const n = ++last.current; // only the answer to the period shown counts; the figures stay in place meanwhile
    setBusy(true);
    api.get('/staff/me/activity', { params: { period } }).then(r => { if (n === last.current) { setData(r.data); setBusy(false); } }).catch(() => { if (n === last.current) { setData(false); setBusy(false); } });
  }, [period]);
  const f = data?.figures, b = data?.previous, team = data?.team, all = data?.period === 'all';

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-6xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Mon activité</h1>
        <p className="text-sm text-ink-3 mt-0.5">Tes chiffres, que toi et les fondateurs voyez.</p>
      </div>
      <Goal />
      <div className="flex flex-wrap items-center gap-3"><Choice label="Période" value={period} onChange={v => put('periode', v)} options={PERIODS} /><p className="text-xs text-ink-3">{compared(period)}</p></div>

      {data === false && <p role="alert" className="text-sm text-red-400">Impossible de charger ton activité.</p>}
      {data === null && <div className="grid grid-cols-2 lg:grid-cols-3 gap-3" role="status" aria-label="Chargement">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-24 rounded-2xl shimmer bg-surface-hover" />)}</div>}
      {data && (
        <div aria-busy={busy} className="space-y-5">
          <dl className={`grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-3 gap-3 ${busy ? 'opacity-60' : ''}`}>
            <Tile icon={CheckCircle2} label="Tickets fermés" now={f.closed} before={b?.closed} lines={[team.closedPerMember !== null && `équipe : ${team.closedPerMember} par personne`]} />
            <Tile icon={HandHelping} label="Pris en charge" now={f.claimed} before={b?.claimed} />
            <Tile icon={MessageSquare} label="Réponses envoyées" now={f.replies} before={b?.replies} lines={[`sur ${f.tickets} ticket(s)`, `${f.notes} note(s) interne(s)`]} />
            <Tile icon={Clock} label={all ? '1re réponse, en moyenne' : '1re réponse (médiane)'} now={all ? f.responseMean : f.responseMedian} before={all ? null : b?.responseMedian} show={fmtSeconds} lower
              lines={[!all && f.responseMean !== null && `en moyenne : ${fmtSeconds(f.responseMean)}`, team.responseMedian !== null && `équipe : ${fmtSeconds(team.responseMedian)}`, `${f.responses} ticket(s)`]} />
            <Tile icon={Star} label="Note moyenne reçue" now={f.rating} before={b?.rating} show={stars} lines={[`${f.ratings} note(s)`, team.rating !== null && `équipe : ${stars(team.rating)}/5`]} />
            <Tile icon={Timer} label="Temps passé" now={f.timeSeconds} before={b?.timeSeconds} show={fmtSeconds} lines={['chronos et temps ajoutés sur la période']} />
          </dl>
          <p className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-2">
            <span className="inline-flex items-center gap-1.5"><Inbox size={13} className="text-primary-light" aria-hidden="true" /><Link to="/queue" className="text-primary-light hover:underline">{`${data.openAssigned} ticket(s) ouvert(s) dans ta file`}</Link></span>
            {data.rank.rank && <span className="inline-flex items-center gap-1.5"><Trophy size={13} className="text-amber-400" aria-hidden="true" />{`Ce mois-ci : ${data.rank.rank} sur ${data.rank.of} au classement, avec ${data.rank.handled} ticket(s) traité(s)`}</span>}
          </p>
          <Folds open={open} onOpen={id => put('vue', id || '')} items={[
            { id: 'evolution', title: 'Évolution', icon: TrendingUp, summary: 'Réponses et notes, semaine par semaine', content: <Trend weekly={data.weekly} /> },
            { id: 'jours', title: 'Jour par jour', icon: CalendarDays, summary: 'Ce que tu as écrit ces 8 semaines', content: <DayByDay days={data.days} /> },
            { id: 'avis', title: 'Avis reçus', icon: Star, summary: `${f.ratings} note(s) sur la période`, content: <Reviews distribution={data.distribution} total={data.distribution.reduce((n, d) => n + d.count, 0)} comments={data.comments} /> },
            { id: 'tickets', title: 'Derniers tickets traités', icon: Ticket, summary: 'Ceux où tu as écrit en dernier', content: <LastTickets tickets={data.recent} /> },
          ]} />
        </div>
      )}
    </div>
  );
}
