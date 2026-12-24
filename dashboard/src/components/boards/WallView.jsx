import React from 'react';
import { AlertTriangle, Siren } from 'lucide-react';
import { fmtMinutes } from '../SlaBadge';
import { BLOCKS, age, toneOf } from './wall';

// One view of a wall screen: the live figures (utils/nocBoard.js), only the blocks asked for, in their order
const STATE_LABEL = { investigating: 'Recherche en cours', identified: 'Cause identifiée', monitoring: 'Correctif en surveillance' };
const TONES = {
  neutral: 'border-overlay/8 text-ink-1',
  bad: 'border-red-500/50 bg-red-500/10 text-red-300',
  warn: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  good: 'border-emerald-500/40 bg-emerald-500/5 text-emerald-300',
};
function Tile({ label, value, sub, tone = 'neutral', big = false, flag }) {
  return (
    <div className={`min-w-0 rounded-2xl border bg-surface-card p-5 flex flex-col ${TONES[tone]}`}>
      <p className="text-sm uppercase tracking-wide text-ink-3">{label}</p>
      <p className={`${big ? 'text-7xl' : 'text-5xl'} font-bold tabular-nums mt-2 leading-none flex flex-wrap items-center gap-3`}><span>{value ?? '—'}</span>
        {flag && ['bad', 'warn'].includes(tone) && <AlertTriangle size={big ? 34 : 24} role="img" aria-label={tone === 'bad' ? 'Seuil rouge atteint' : 'Seuil orange atteint'} />}</p>
      {sub && <p className="text-sm text-ink-3 mt-2">{sub}</p>}
    </div>
  );
}
const PANEL = 'min-w-0 rounded-2xl border border-overlay/8 bg-surface-card p-5';

function Incidents({ data }) {
  return (
    <section className={PANEL}>
      <h2 className="text-lg font-semibold flex items-center gap-2"><Siren size={18} className="text-red-400 shrink-0" /> Incidents majeurs en cours</h2>
      {!data.incidents.length ? <p className="text-ink-3 mt-3">Aucun incident en cours</p> : (
        <ul className="mt-3 space-y-3">
          {data.incidents.map(i => (
            <li key={i.id} className="rounded-xl border border-red-500/40 bg-red-500/10 p-3">
              <p className="font-semibold text-red-200 wrap-anywhere" translate="no">{i.title}</p>
              <p className="text-sm text-ink-3">{`${STATE_LABEL[i.state] || i.state} · depuis ${age(i.createdAt)} · ${i.tickets} ticket(s) lié(s)`}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
function Teams({ data }) {
  return (
    <section className={PANEL}>
      <h2 className="text-lg font-semibold">Par équipe</h2>
      {!data.teams.length ? <p className="text-ink-3 mt-3">Aucun ticket ouvert</p> : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Par équipe"><table className="w-full mt-3 text-base text-ink-1">
          <thead>
            <tr className="text-left text-sm text-ink-3"><th scope="col" className="pb-2 font-medium">Équipe</th><th scope="col" className="pb-2 font-medium text-right">Ouverts</th><th scope="col" className="pb-2 font-medium text-right">Sans personne</th><th scope="col" className="pb-2 font-medium text-right">Hors délai</th></tr>
          </thead>
          <tbody>
            {data.teams.map(t => (
              <tr key={t.id ?? 'none'} className="border-t border-overlay/6">
                <th scope="row" className="py-2 text-left font-medium">{t.name ? <span translate="no">{t.name}</span> : 'Sans équipe'}</th>
                <td className="py-2 text-right tabular-nums">{t.open}</td>
                <td className="py-2 text-right tabular-nums">{t.unassigned}</td>
                <td className={`py-2 text-right tabular-nums font-semibold ${t.breached ? 'text-red-400' : ''}`}>{t.breached}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </section>
  );
}
function Oldest({ data, hideSubjects }) {
  return (
    <section className={PANEL}>
      <h2 className="text-lg font-semibold flex items-center gap-2"><AlertTriangle size={18} className="text-amber-400 shrink-0" /> Attendent une réponse depuis le plus longtemps</h2>
      {!data.oldest.length ? <p className="text-ink-3 mt-3">Aucun ticket en attente</p> : (
        <ol className="mt-3 space-y-2">
          {data.oldest.map(t => (
            <li key={t.id} className="flex items-baseline gap-3">
              <span className="tabular-nums text-amber-300 font-semibold w-20 shrink-0">{age(t.createdAt)}</span>
              <span className="min-w-0 wrap-anywhere"><span className="text-ink-3">#{t.id}</span> {!hideSubjects && <span translate="no">{t.subject || '—'}</span>}{t.team && <span className="text-ink-3 text-sm" translate="no"> · {t.team}</span>}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function WallView({ data, blocks, levels, hideSubjects, flag }) {
  const now = {
    open: { value: data.open, sub: `${data.unassigned} sans personne attribuée` },
    waiting: { value: data.waiting, sub: data.oldestWaitingAt ? `le plus ancien attend depuis ${age(data.oldestWaitingAt)}` : 'tous ont reçu une réponse' },
    breached: { value: data.breached, sub: `${data.atRisk} à moins d'1 h de l'échéance` }, urgent: { value: data.urgent },
    openedToday: { value: data.today.opened }, closedToday: { value: data.today.closed },
    median: { value: data.today.firstResponseMedianMin == null ? null : fmtMinutes(data.today.firstResponseMedianMin), sub: `${data.today.answered} ticket(s) ayant reçu leur 1re réponse aujourd'hui` },
    p90: { value: data.today.firstResponseP90Min == null ? null : fmtMinutes(data.today.firstResponseP90Min) },
  };
  const of = group => blocks.map(id => BLOCKS.find(b => b[0] === id)).filter(b => b?.[2] === group);
  const PANELS = { incidents: Incidents, teams: Teams, oldest: Oldest };
  // Fewer blocks than columns: they take the whole width. The width followed is the one of the screen's
  // own box, so that a preview or a larger text keeps the page in order
  const cols = (n, max) => ({ 1: '', 2: '@4xl:grid-cols-2', 3: '@4xl:grid-cols-3', 4: '@4xl:grid-cols-4' })[Math.min(n, max)];
  const tiles = (group, label, big) => of(group).length > 0 && (
    <section aria-label={label} className={`grid gap-4 ${of(group).length > 1 ? 'grid-cols-2' : ''} ${cols(of(group).length, 4)}`}>
      {of(group).map(([id, title]) => <Tile key={id} big={big} label={title} {...now[id]} tone={toneOf(id, data, levels)} flag={flag} />)}
    </section>
  );
  return (
    <div className="@container"><div className="space-y-5">
      {tiles('now', 'En ce moment', true)}
      {tiles('day', 'Aujourd\'hui', false)}
      {of('panel').length > 0 && <div className={`grid gap-4 ${cols(of('panel').length, 3)}`}>{of('panel').map(([id]) => { const P = PANELS[id]; return <P key={id} data={data} hideSubjects={hideSubjects} />; })}</div>}
    </div></div>
  );
}
