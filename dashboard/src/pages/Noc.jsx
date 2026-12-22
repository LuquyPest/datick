// NOC mode (v12, ROADMAP 3.7): a wall screen of the support right now, large and readable from a
// distance, without the menu. Read from GET /api/analytics/noc every 30 seconds and a few seconds
// after a ticket changes (SSE). Full screen with the button or the F key; Échap leaves it.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Maximize2, Minimize2, ArrowLeft, AlertTriangle, Siren } from 'lucide-react';
import api from '../api';
import { useSSECtx } from '../context/SSEContext';
import { fmtMinutes } from '../components/SlaBadge';
import { fmtTime } from '../utils/format';
import { isSingleKey, singleKeysOn } from '../utils/displayPrefs';

const REFRESH_MS = 30000;
const age = d => fmtMinutes(Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000)));
const STATE_LABEL = { investigating: 'Recherche en cours', identified: 'Cause identifiée', monitoring: 'Correctif en surveillance' };

function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function Tile({ label, value, sub, tone = 'neutral', big = false }) {
  const tones = {
    neutral: 'border-overlay/8 text-ink-1',
    bad: 'border-red-500/50 bg-red-500/10 text-red-300',
    warn: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
    good: 'border-emerald-500/40 bg-emerald-500/5 text-emerald-300',
  };
  return (
    <div className={`rounded-2xl border bg-surface-card p-5 flex flex-col ${tones[tone]}`}>
      <p className="text-sm uppercase tracking-wide text-ink-3">{label}</p>
      <p className={`${big ? 'text-7xl' : 'text-5xl'} font-bold tabular-nums mt-2 leading-none`}>{value ?? '—'}</p>
      {sub && <p className="text-sm text-ink-3 mt-2">{sub}</p>}
    </div>
  );
}

export default function Noc() {
  const sse = useSSECtx();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [full, setFull] = useState(() => !!document.fullscreenElement);
  const [, setTick] = useState(0);
  const timer = useRef(null);

  const load = useCallback(() => {
    api.get('/analytics/noc').then(r => { setData(r.data); setError(false); }).catch(() => setError(true));
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    const clock = setInterval(() => setTick(t => t + 1), 1000 * 15);
    return () => { clearInterval(id); clearInterval(clock); clearTimeout(timer.current); };
  }, [load]);

  // A ticket changed: reload a little later (several changes at once give one reading)
  useEffect(() => {
    const bus = sse?.bus?.current;
    if (!bus) return undefined;
    const soon = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 3000); };
    const types = ['ticket', 'new_ticket', 'assigned', 'resync'];
    types.forEach(t => bus.addEventListener(t, soon));
    return () => types.forEach(t => bus.removeEventListener(t, soon));
  }, [sse, load]);

  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement);
    const onKey = e => {
      if (e.key.toLowerCase() !== 'f' || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || (isSingleKey(e) && !singleKeysOn())) return;
      toggleFull();
    };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('fullscreenchange', onChange); window.removeEventListener('keydown', onKey); };
  }, []);

  return (
    <main className="min-h-screen bg-base text-ink-1 p-6 space-y-5">
      <header className="flex flex-wrap items-center gap-4">
        {!full && (
          <Link to="/analytics" className="flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink-1">
            <ArrowLeft size={16} /> Analytiques
          </Link>
        )}
        <h1 className="text-2xl font-bold flex-1">Mode NOC</h1>
        <p className="text-sm text-ink-3" aria-live="polite">
          {error ? <span className="text-red-400">Connexion perdue, nouvel essai dans 30 s</span> : data ? `Mis à jour à ${fmtTime(data.generatedAt, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Chargement…'}
        </p>
        <button type="button" onClick={toggleFull} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold bg-surface border border-overlay/8 hover:text-ink-1 text-ink-2">
          {full ? <><Minimize2 size={14} /> Quitter le plein écran</> : <><Maximize2 size={14} /> Plein écran</>}
        </button>
      </header>

      {data && (
        <>
          <section aria-label="En ce moment" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Tile big label="Tickets ouverts" value={data.open} sub={`${data.unassigned} sans personne attribuée`} />
            <Tile big label="Sans première réponse" value={data.waiting} tone={data.waiting ? 'warn' : 'good'} sub={data.oldestWaitingAt ? `le plus ancien attend depuis ${age(data.oldestWaitingAt)}` : 'tous ont reçu une réponse'} />
            <Tile big label="Objectif SLA dépassé" value={data.breached} tone={data.breached ? 'bad' : 'good'} sub={`${data.atRisk} à moins d'1 h de l'échéance`} />
            <Tile big label="Priorité urgente ou majeure" value={data.urgent} tone={data.urgent ? 'warn' : 'neutral'} />
          </section>

          <section aria-label="Aujourd'hui" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Tile label="Ouverts aujourd'hui" value={data.today.opened} />
            <Tile label="Fermés aujourd'hui" value={data.today.closed} />
            <Tile label="1re réponse, médiane du jour" value={data.today.firstResponseMedianMin == null ? null : fmtMinutes(data.today.firstResponseMedianMin)} sub={`${data.today.answered} ticket(s) ayant reçu leur 1re réponse aujourd'hui`} />
            <Tile label="1re réponse, 90e centile du jour" value={data.today.firstResponseP90Min == null ? null : fmtMinutes(data.today.firstResponseP90Min)} />
          </section>

          <div className="grid lg:grid-cols-3 gap-4">
            <section className="rounded-2xl border border-overlay/8 bg-surface-card p-5 lg:col-span-1">
              <h2 className="text-lg font-semibold flex items-center gap-2"><Siren size={18} className="text-red-400" /> Incidents majeurs en cours</h2>
              {!data.incidents.length ? <p className="text-ink-3 mt-3">Aucun incident en cours</p> : (
                <ul className="mt-3 space-y-3">
                  {data.incidents.map(i => (
                    <li key={i.id} className="rounded-xl border border-red-500/40 bg-red-500/10 p-3">
                      <p className="font-semibold text-red-200" translate="no">{i.title}</p>
                      <p className="text-sm text-ink-3">{`${STATE_LABEL[i.state] || i.state} · depuis ${age(i.createdAt)} · ${i.tickets} ticket(s) lié(s)`}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-overlay/8 bg-surface-card p-5 lg:col-span-1">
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

            <section className="rounded-2xl border border-overlay/8 bg-surface-card p-5 lg:col-span-1">
              <h2 className="text-lg font-semibold flex items-center gap-2"><AlertTriangle size={18} className="text-amber-400" /> Attendent une réponse depuis le plus longtemps</h2>
              {!data.oldest.length ? <p className="text-ink-3 mt-3">Aucun ticket en attente</p> : (
                <ol className="mt-3 space-y-2">
                  {data.oldest.map(t => (
                    <li key={t.id} className="flex items-baseline gap-3">
                      <span className="tabular-nums text-amber-300 font-semibold w-20 shrink-0">{age(t.createdAt)}</span>
                      <span className="min-w-0"><span className="text-ink-3">#{t.id}</span> <span translate="no">{t.subject || '—'}</span>{t.team && <span className="text-ink-3 text-sm" translate="no"> · {t.team}</span>}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
