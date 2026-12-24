// Report builder (v12, ROADMAP 3.7): rows, optional columns (cross table), measures, period and
// comparison with the previous period, read from GET /api/analytics/builder. The choice lives in
// the address (?tab=builder&rows=…), so a report is shared or bookmarked by its link.
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Download, Table2, Link as LinkIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { SkeletonCard } from './Skeleton';
import { fmtMinutes } from './SlaBadge';
import { fmtDay } from '../utils/format';
import Figure from './Figure';
import SavedReport from './reports/SavedReport';

export const DIMENSIONS = [
  ['team', 'Équipe'], ['category', 'Catégorie'], ['subject', 'Sujet'], ['channel', 'Canal'], ['type', 'Type'],
  ['organization', 'Organisation'], ['assignee', 'Personne'], ['priority', 'Priorité'], ['status', 'État'],
  ['month', 'Mois'], ['week', 'Semaine'], ['weekday', 'Jour de la semaine'],
];
// id, label, better when higher ('up') or lower ('down'), display
const hours = v => `${String(v).replace('.', ',')} h`;
export const MEASURES = [
  ['opened', 'Tickets ouverts', null, v => v],
  ['closed', 'Fermés', null, v => v],
  ['stillOpen', 'Encore ouverts', 'down', v => v],
  ['firstResponseMedianMin', '1re réponse, médiane', 'down', fmtMinutes],
  ['firstResponseP90Min', '1re réponse, 90e centile', 'down', fmtMinutes],
  ['resolutionMedianHours', 'Résolution, médiane', 'down', hours],
  ['resolutionP90Hours', 'Résolution, 90e centile', 'down', hours],
  ['avgRating', 'Note moyenne', 'up', v => `${String(v).replace('.', ',')} / 5`],
  ['ttoMetPct', 'Prise en charge dans le délai', 'up', v => `${v} %`],
  ['ttrMetPct', 'Résolution dans le délai', 'up', v => `${v} %`],
  ['timeHours', 'Temps passé', null, hours],
];
const MEASURE = Object.fromEntries(MEASURES.map(m => [m[0], m]));
const DIM_IDS = DIMENSIONS.map(d => d[0]);
const TIME_DIMS = ['month', 'week', 'weekday'];

const field = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs';
const card = 'bg-surface-card border border-overlay/6 rounded-2xl p-5';

// The builder's choice from the address, with the defaults
function fromUrl(q) {
  const rows = DIM_IDS.includes(q.get('rows')) ? q.get('rows') : 'team';
  const cols = DIM_IDS.includes(q.get('cols')) && q.get('cols') !== rows ? q.get('cols') : '';
  const measures = (q.get('measures') || '').split(',').filter(m => MEASURE[m]);
  return {
    rows, cols, measures: measures.length ? measures : ['opened', 'firstResponseMedianMin', 'firstResponseP90Min', 'resolutionMedianHours', 'resolutionP90Hours'],
    compare: q.get('compare') === '1',
  };
}

const show = (m, v) => (v == null ? '—' : MEASURE[m][3](v));

// The previous value and the change, coloured when one direction is better
function Delta({ m, cur, prev }) {
  if (prev === undefined) return null;
  if (prev == null || cur == null) return <span className="block text-[10px] text-ink-4">{`avant : ${show(m, prev)}`}</span>;
  const better = MEASURE[m][2];
  const diff = Math.round((cur - prev) * 100) / 100;
  const pct = prev !== 0 ? Math.round(((cur - prev) / Math.abs(prev)) * 100) : null;
  const good = better && diff ? (better === 'up' ? diff > 0 : diff < 0) : null;
  return (
    <span className="block text-[10px]">
      {diff === 0 ? <span className="text-ink-4">= </span> : <span className={good === null ? 'text-ink-2' : good ? 'text-emerald-400' : 'text-red-400'}>{diff > 0 ? '▲' : '▼'}{pct != null ? ` ${Math.abs(pct)} %` : ''} </span>}
      <span className="text-ink-4">{`avant : ${show(m, prev)}`}</span>
    </span>
  );
}

// `period` is the one of the page; `onQuery` writes in the address
// rights: may share a report and schedule its sending
export default function ReportBuilder({ period, query, onQuery, rights = false }) {
  const [opts, setOpts] = useState(() => fromUrl(query));
  const [data, setData] = useState(null);
  const set = patch => setOpts(o => {
    const next = { ...o, ...patch };
    if (next.cols === next.rows) next.cols = '';
    if (next.cols && next.measures.length > 1) next.measures = next.measures.slice(0, 1);
    return next;
  });
  const params = useMemo(() => {
    const p = { rows: opts.rows, measures: opts.measures.join(','), ...period.params };
    if (opts.cols) p.cols = opts.cols;
    if (opts.compare) p.compare = '1';
    return p;
  }, [opts, period.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const qs = new URLSearchParams(params).toString();

  // Keep the address in step: the link reopens the same report
  useEffect(() => {
    onQuery({ tab: 'builder', rows: opts.rows, measures: opts.measures.join(','), cols: opts.cols || null, compare: opts.compare ? '1' : null });
  }, [opts]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let live = true;
    setData(null);
    api.get('/analytics/builder', { params }).then(r => live && setData(r.data)).catch(() => live && setData(false));
    return () => { live = false; };
  }, [qs]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMeasure = id => {
    if (opts.cols) return set({ measures: [id] });
    const has = opts.measures.includes(id);
    if (has && opts.measures.length === 1) return;
    set({ measures: has ? opts.measures.filter(m => m !== id) : MEASURES.map(m => m[0]).filter(m => m === id || opts.measures.includes(m)) });
  };
  const copyLink = () => {
    navigator.clipboard?.writeText(window.location.href).then(() => toast.success('Lien du rapport copié'), () => toast.error('Copie impossible'));
  };
  const range = p => `${fmtDay(p.from)} → ${fmtDay(new Date(new Date(p.to).getTime() - 1))}`;
  // A figure opens its tickets; a share of deadlines met opens those that missed theirs, even at 0 %
  const LATE = ['ttoMetPct', 'ttrMetPct'];
  const cell = (m, v, at, title) => (
    <Figure q={(LATE.includes(m) ? v != null && v < 100 : v) ? { ...params, compare: undefined, measures: undefined, kind: 'cell', measure: m, ...at } : null}
      title={title} hint={LATE.includes(m) ? 'Hors délai' : null}>{show(m, v)}</Figure>
  );
  const timeDim = TIME_DIMS.includes(opts.rows) || TIME_DIMS.includes(opts.cols);

  return (
    <div className="space-y-5">
      <SavedReport id={Number(query.get('saved')) || null} options={{ ...opts, days: Number(period.id) || null }} rights={rights} onSaved={id => onQuery({ saved: id ? String(id) : null })} />
      <div className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-ink-3 space-y-1">
            <span className="block">Lignes</span>
            <select value={opts.rows} onChange={e => set({ rows: e.target.value })} className={field}>
              {DIMENSIONS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
            </select>
          </label>
          <label className="text-xs text-ink-3 space-y-1">
            <span className="block">Colonnes</span>
            <select value={opts.cols} onChange={e => set({ cols: e.target.value })} className={field}>
              <option value="">Les mesures</option>
              {DIMENSIONS.filter(([id]) => id !== opts.rows).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-ink-2 pb-1.5">
            <input type="checkbox" checked={opts.compare} onChange={e => set({ compare: e.target.checked })} className="accent-primary" />
            Comparer à la période précédente
          </label>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button type="button" onClick={copyLink} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-2 bg-surface border border-overlay/8 hover:text-ink-1">
              <LinkIcon size={12} /> Copier le lien
            </button>
            {['csv', 'xlsx', 'pdf'].map(f => (
              <a key={f} href={`/api/analytics/export/builder.${f}?${qs}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-primary-light bg-primary/10 border border-primary/20 hover:bg-primary/20">
                <Download size={12} /> {f.toUpperCase()}
              </a>
            ))}
            {rights && <Link to={`/analytics/programmes/nouveau?${new URLSearchParams({ contenu: 'builder', rows: opts.rows, measures: opts.measures.join(','), ...(opts.cols ? { cols: opts.cols } : {}), ...(opts.compare ? { compare: '1' } : {}) })}`}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-2 bg-surface border border-overlay/8 hover:text-ink-1"><CalendarClock size={12} aria-hidden="true" />Programmer l'envoi</Link>}
          </div>
        </div>
        <fieldset>
          <legend className="text-xs text-ink-3 mb-1.5">{opts.cols ? 'Mesure du tableau croisé' : 'Mesures'}</legend>
          <div className="flex flex-wrap gap-1.5">
            {MEASURES.map(([id, l]) => {
              const on = opts.measures.includes(id);
              return (
                <button key={id} type="button" aria-pressed={on} onClick={() => toggleMeasure(id)}
                  className={`px-2.5 py-1 rounded-lg text-xs border ${on ? 'bg-primary/15 text-primary-light border-primary/40' : 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1'}`}>{l}</button>
              );
            })}
          </div>
        </fieldset>
        {opts.compare && timeDim && <p className="text-[11px] text-ink-4">Avec une dimension de temps, seule la ligne Total est comparée : les mois ou les semaines de deux périodes ne se correspondent pas.</p>}
      </div>

      {data === false && <p className="text-sm text-red-400">Impossible de charger le rapport.</p>}
      {data === null && <SkeletonCard />}
      {data && (
        <div className={card}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
            <h2 className="text-sm font-semibold text-ink-1 flex items-center gap-2"><Table2 size={14} className="text-primary-light" /> <span>{`${data.total} ticket(s) ouvert(s) sur la période`}</span></h2>
            <span className="text-[11px] text-ink-4">{range(data.period)}</span>
            {data.previous && <span className="text-[11px] text-ink-4">{`Période précédente : ${range(data.previous)}, ${data.previous.tickets} ticket(s)`}</span>}
          </div>
          {data.truncated && <p className="text-[11px] text-amber-400 mb-2">Trop de tickets : seuls les 50 000 premiers de chaque période sont comptés.</p>}
          {!data.lines.length ? <p className="text-xs text-ink-4">Aucun ticket sur la période</p> : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tableau du rapport">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-ink-3 border-b border-overlay/6">
                    <th scope="col" className="py-2 pr-3 font-medium">{DIMENSIONS.find(d => d[0] === data.rows)?.[1]}</th>
                    {data.cols
                      ? <>{data.columns.map(c => <th key={c.key} scope="col" className="py-2 pr-3 font-medium whitespace-nowrap" translate="no">{c.label}</th>)}<th scope="col" className="py-2 pr-3 font-semibold">Total</th></>
                      : data.measures.map(m => <th key={m} scope="col" className="py-2 pr-3 font-medium whitespace-nowrap">{MEASURE[m][1]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.lines.map(l => (
                    <tr key={l.key} className="border-b border-overlay/4 text-ink-2 align-top">
                      <th scope="row" className="py-2 pr-3 text-left font-medium text-ink-1">{l.label}</th>
                      {data.cols
                        ? <>
                          {data.columns.map(c => <td key={c.key} className="py-2 pr-3 tabular-nums">{cell(data.measures[0], l.cells[c.key][data.measures[0]], { row: l.key, col: c.key }, `${l.label} · ${c.label}`)}{l.prevCells && <Delta m={data.measures[0]} cur={l.cells[c.key][data.measures[0]]} prev={l.prevCells[c.key][data.measures[0]]} />}</td>)}
                          <td className="py-2 pr-3 tabular-nums font-semibold text-ink-1">{cell(data.measures[0], l.total[data.measures[0]], { row: l.key }, l.label)}{l.prev && <Delta m={data.measures[0]} cur={l.total[data.measures[0]]} prev={l.prev[data.measures[0]]} />}</td>
                        </>
                        : data.measures.map(m => <td key={m} className="py-2 pr-3 tabular-nums">{cell(m, l.total[m], { row: l.key }, `${l.label} · ${MEASURE[m][1]}`)}{l.prev && <Delta m={m} cur={l.total[m]} prev={l.prev[m]} />}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="text-ink-1 font-semibold align-top">
                    <th scope="row" className="py-2 pr-3 text-left">Total</th>
                    {data.cols
                      ? <>
                        {data.columns.map(c => <td key={c.key} className="py-2 pr-3 tabular-nums">{cell(data.measures[0], data.grand.cells[c.key][data.measures[0]], { col: c.key }, c.label)}</td>)}
                        <td className="py-2 pr-3 tabular-nums">{cell(data.measures[0], data.grand.total[data.measures[0]], {}, 'Total')}{data.grand.prev && <Delta m={data.measures[0]} cur={data.grand.total[data.measures[0]]} prev={data.grand.prev[data.measures[0]]} />}</td>
                      </>
                      : data.measures.map(m => <td key={m} className="py-2 pr-3 tabular-nums">{cell(m, data.grand.total[m], {}, MEASURE[m][1])}{data.grand.prev && <Delta m={m} cur={data.grand.total[m]} prev={data.grand.prev[m]} />}</td>)}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {data.moreLines > 0 && <p className="text-[11px] text-ink-4 mt-2">{`${data.moreLines} ligne(s) de plus dans l'export CSV`}</p>}
        </div>
      )}
      <CalculationMethods />
    </div>
  );
}

// How each figure is computed (also in the documentation: Équipe → Les rapports → Méthodes de calcul)
export function CalculationMethods() {
  const items = [
    ['Tickets pris en compte', "Ceux ouverts sur la période, sans les tickets fusionnés dans un autre ni ceux que tu n'as pas le droit de voir (confidentiels, restreints à un grade)."],
    ['Médiane', 'La valeur du milieu : la moitié des tickets a pris moins de temps, l\'autre moitié plus. Elle ne bouge pas pour quelques tickets très longs, contrairement à la moyenne.'],
    ['90e centile', 'Le délai sous lequel se trouvent 90 % des tickets (méthode du rang le plus proche) : il montre ce que vivent les demandeurs les moins bien servis.'],
    ['1re réponse', "De l'ouverture du ticket à la première réponse du staff au demandeur ; les notes internes ne comptent pas. Seuls les tickets qui ont reçu une réponse entrent dans le calcul."],
    ['Résolution', 'De l\'ouverture à la fermeture, pour les tickets fermés. En heures, à un dixième près.'],
    ['Dans le délai', "Part des tickets dont l'objectif de la politique SLA (prise en charge ou résolution) a été tenu, parmi ceux qui avaient cet objectif et l'ont atteint."],
    ['Note moyenne', 'Moyenne des notes de satisfaction (1 à 5) laissées sur les tickets du groupe.'],
    ['Temps passé', 'Somme du temps saisi sur les tickets du groupe, quelle que soit sa date.'],
    ['Totaux', 'Chaque total est recalculé sur tous les tickets concernés : la médiane du total n\'est pas la somme ni la moyenne des médianes.'],
    ['Période précédente', "La période de même longueur juste avant celle choisie (les 30 jours d'avant pour 30 jours)."],
  ];
  return (
    <details className={card}>
      <summary className="text-sm font-semibold text-ink-1 cursor-pointer">Méthodes de calcul</summary>
      <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr] text-xs">
        {items.map(([t, d]) => <React.Fragment key={t}><dt className="font-semibold text-ink-1">{t}</dt><dd className="text-ink-3">{d}</dd></React.Fragment>)}
      </dl>
    </details>
  );
}
