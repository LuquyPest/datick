import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, CircleCheck, Star } from 'lucide-react';
import api from '../../api';
import PeriodBar, { readPeriod } from '../../components/PeriodBar';
import { SECONDARY } from '../../components/RecordPage';
import { CARD } from '../../components/sla/shared';
import { num, Rating, SatisfactionHeader, TODO } from '../../components/satisfaction';
import { fmtDate } from '../../utils/format';

// What waits first, then the figures of the period. Each figure leads to the answers behind it
const since = change => `${change} par rapport à la période d'avant`;
const gap = (now, before, unit) => (now === null || before === null || now === undefined || before === undefined ? null
  : now === before ? 'comme la période d\'avant' : since(`${now > before ? '+' : '−'}${num(Math.abs(now - before))}${unit}`));
const result = q => (q.type === 'rating' ? `${num(q.average)} / 5` : q.type === 'yesno' ? `${num(q.yesPct)} % de oui` : q.type === 'nps' ? `NPS ${num(q.score)}` : q.type === 'ces' ? `CES ${num(q.average)} / 7` : null);

export default function Overview({ rights }) {
  const [params, setParams] = useSearchParams(), period = readPeriod(params), key = JSON.stringify(period.params);
  const set = o => setParams(p => { const n = new URLSearchParams(p); for (const [k, v] of Object.entries(o)) if (v === null || v === '') n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const [got, setGot] = useState(null), [failed, setFailed] = useState(false), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    api.get('/surveys/overview', { params: JSON.parse(key) }).then(r => { if (live) setGot({ key, ...r.data }); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [key, tick]);
  const d = got, late = !!d && d.key !== key, w = d?.waiting, max = Math.max(1, ...(d?.distribution || []).map(x => x.count));
  const behind = more => `/satisfaction/reponses?${new URLSearchParams({ periode: `${period.from}_${period.to}`, ...more })}`;
  const To = ({ to, children, className = '' }) => (rights.reads && to ? <Link to={to} className={`${className} hover:text-primary-light`}>{children}</Link> : <span className={className}>{children}</span>);
  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-6xl">
      <SatisfactionHeader here="/satisfaction" reads={rights.reads} />
      {failed ? <p role="alert" className="text-sm text-ink-2"><span>Impossible de charger la satisfaction.</span> <button type="button" onClick={() => setTick(t => t + 1)} className="text-primary-light underline">Réessayer</button></p> : (
        <>
          {rights.reads && (
            <section aria-label="Notes basses en attente" className={`${CARD} min-h-24 space-y-3 ${w?.new ? 'border-amber-500/25' : ''}`}>
              {!d ? <div className="h-5 w-64 max-w-full rounded bg-overlay/6 animate-pulse" role="status" aria-label="Chargement" />
                : !d.threshold ? <p className="text-sm text-ink-2"><span>Aucune note n'est considérée comme basse dans cet espace : rien n'est signalé.</span></p>
                : !w?.new && !w?.taken ? <p className="flex items-center gap-2 text-sm text-ink-1"><CircleCheck size={16} className="text-emerald-400 shrink-0" aria-hidden="true" /><span>Aucune note basse n'attend.</span></p> : (
                  <>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <h2 className="text-sm font-semibold text-ink-1">{w.new ? `${w.new} note(s) basse(s) sans personne` : 'Toutes les notes basses sont confiées'}</h2>
                      {w.taken > 0 && <span className="text-xs text-ink-3">{`${w.taken} confiée(s), pas encore traitée(s)`}</span>}
                      {w.mine > 0 && <Link to="/satisfaction/a-traiter?etat=attente&suivi=moi" className="text-xs text-primary-light underline">{`${w.mine} pour moi`}</Link>}
                      <Link to={TODO} className={`${SECONDARY} ml-auto`}>Tout voir</Link>
                    </div>
                    {w.first.length > 0 && <ul className="divide-y divide-overlay/6">
                      {w.first.map(r => (
                        <li key={r.id}><Link to={`/satisfaction/reponses/${r.id}`} className="flex items-center gap-3 py-2.5 text-sm hover:text-primary-light">
                          <Rating value={r.rating} />
                          <span className="min-w-0 flex-1"><span className="block text-ink-1 wrap-anywhere" translate="no">{r.subject || `#${r.ticketId}`}</span><span className="block text-xs text-ink-3 wrap-anywhere"><span translate="no">{r.owner}</span> · <time>{fmtDate(r.at)}</time></span></span>
                          <ChevronRight size={15} className="text-ink-4 shrink-0" aria-hidden="true" /></Link></li>
                      ))}
                    </ul>}
                  </>
                )}
            </section>
          )}
          <PeriodBar period={period} onChange={set} />
          <div className={`space-y-5 ${late ? 'opacity-60' : ''}`} aria-busy={!d || late || undefined}>
            <dl className="grid gap-3 grid-cols-2 lg:grid-cols-4">
              {[['Taux de réponse', d && `${num(d.survey.ratePct)} %`, d && gap(d.survey.ratePct, d.before.ratePct, ' pt'), d && `${d.survey.answered} réponse(s) sur ${d.survey.sent} enquête(s) envoyée(s)`],
                ['Note moyenne', d && `${num(d.average)} / 5`, d && gap(d.average, d.before.average, ''), null], ['Notes reçues', d && num(d.total), d && gap(d.total, d.before.total, ''), null, behind({})], ['Avec un commentaire', d && num(d.comments), null, null, behind({ commentaire: 'avec' })]].map(([label, value, change, sub, to]) => (
                <div key={label} className={`${CARD} min-w-0 min-h-28`}><dt className="text-xs text-ink-3">{label}</dt><dd className="text-2xl font-bold text-ink-1 tabular-nums wrap-anywhere">{value ? <To to={to}>{value}</To> : <span className="text-ink-4">…</span>}</dd>
                  {change && <dd className="text-xs text-ink-3">{change}</dd>}{sub && <dd className="text-xs text-ink-3">{sub}</dd>}</div>
              ))}
            </dl>
            <div className="grid gap-5 lg:grid-cols-2 items-start">
              <section className={`${CARD} min-h-52`} aria-labelledby="repartition">
                <h2 id="repartition" className="text-sm font-semibold text-ink-1 mb-3">Répartition des notes</h2>
                <ul className="space-y-2.5">
                  {[5, 4, 3, 2, 1].map(n => { const count = d?.distribution.find(x => x.rating === n)?.count || 0; return (
                    <li key={n} className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-2 text-xs"><span className="inline-flex items-center gap-1 text-ink-2 tabular-nums">{n}<Star size={11} className="text-amber-400 fill-amber-400" aria-hidden="true" /></span>
                      <span aria-hidden="true">{count > 0 && <span className="block h-2 rounded-r-[4px] bg-[var(--viz-1)]" style={{ width: `${Math.max(2, count / max * 100)}%` }} />}</span>
                      <span className="text-right tabular-nums text-ink-1">{count > 0 && rights.reads ? <Link to={behind({ note: n })} aria-label={`Lire les notes de ${n} sur 5 : ${count}`} className="inline-block px-1 py-0.5 underline decoration-overlay/20 hover:text-primary-light">{count}</Link> : count}</span></li>
                  ); })}
                </ul>
              </section>
              <section className={`${CARD} min-h-52`} aria-labelledby="questions">
                <h2 id="questions" className="text-sm font-semibold text-ink-1 mb-3">Réponses aux questions</h2>
                {d && (d.mode === 'external' ? <p className="text-xs text-ink-3">L'enquête est faite par ton outil : ses réponses ne reviennent pas ici.</p>
                  : !d.survey.questions.length ? <p className="text-xs text-ink-3">Aucune question en plus de la note et du commentaire.</p> : (
                    <ul className="space-y-3">
                      {d.survey.questions.map((q, i) => (
                        <li key={`${q.type}${q.label}${i}`} className="flex flex-wrap items-baseline gap-x-3 text-xs"><span className="flex-1 min-w-40 text-ink-2 wrap-anywhere"><span translate="no">{q.label}</span>{q.past && <span className="text-ink-3">{' '}<span>(n'est plus posée)</span></span>}</span>
                          <span className="tabular-nums text-ink-1 font-medium">{q.answers && result(q)}</span><span className="tabular-nums text-ink-3">{`${q.answers} réponse(s)`}</span></li>
                      ))}
                    </ul>
                  ))}
                {d && rights.manages && <Link to="/satisfaction/enquete" className="inline-block mt-4 py-1 text-xs text-primary-light underline">Changer l'enquête</Link>}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
