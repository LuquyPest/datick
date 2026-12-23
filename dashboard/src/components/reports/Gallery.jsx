import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, FileText, Search, Users } from 'lucide-react';
import api from '../../api';
import { translateText } from '../../i18n';
import { CARD, FIELD } from '../sla/shared';
import { DIMENSIONS, MEASURES } from '../ReportBuilder';
import { GROUPS, REPORTS, STARTS, builderHref } from './catalog';
import { ICONS, REASON } from './shared';

// Analytiques (v19.1): every report at a glance, one opened at a time. What failed to leave comes first,
// then the reports one kept, those of Datick by question, and the tables already written.
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const word = (list, id) => list.find(x => x[0] === id)?.[1] || id;

function Card({ to, icon: Icon, title, own, children }) {
  return (
    <li>
      <Link to={to} className="h-full flex gap-3.5 rounded-2xl border border-overlay/6 bg-surface-card p-4 hover:border-overlay/20">
        <Icon size={19} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
        <span className="min-w-0"><span translate={own ? 'no' : undefined} className="block text-sm font-semibold text-ink-1 wrap-anywhere">{title}</span>{' '}<span className="block mt-1 text-xs text-ink-3">{children}</span></span>
      </Link>
    </li>
  );
}
const Section = ({ id, title, children }) => <section aria-labelledby={id} className="space-y-3"><h2 id={id} className="text-sm font-semibold text-ink-1">{title}</h2><ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</ul></section>;

export default function Gallery({ rights }) {
  const [q, setQ] = useState(''), [saved, setSaved] = useState([]), [sent, setSent] = useState(null);
  useEffect(() => {
    api.get('/analytics/saved').then(r => setSaved(r.data?.reports || [])).catch(() => null);
    if (rights) api.get('/analytics/scheduled').then(r => setSent(r.data)).catch(() => null);
  }, [rights]);
  // The words are looked for in the language of the screen
  const words = plain(q).split(/\s+/).filter(Boolean), has = (...texts) => { const t = plain(texts.join(' ')); return words.every(w => t.includes(w)); };
  const said = (...texts) => has(...texts.map(translateText));
  const failed = [...(sent?.reports || []).filter(r => r.active && r.last && r.last.result !== 'done').map(r => ({ key: r.id, to: `/analytics/programmes/${r.id}`, name: r.name, own: true, why: r.last.reason })),
    ...(sent?.others || []).filter(o => o.active && o.last && o.last.result !== 'done').map(o => ({ key: o.kind, to: `/analytics?tab=sendings&kind=${o.kind}`, name: { weekly: 'Rapport hebdomadaire', monthly: 'Rapport mensuel', org: 'Rapport d\'organisation' }[o.kind], why: o.last.reason }))];
  const mine = saved.filter(r => has(r.name));
  const groups = GROUPS.map(g => ({ ...g, list: g.tabs.filter(t => (!REPORTS[t].rights || rights) && said(REPORTS[t].label, REPORTS[t].text)) })).filter(g => g.list.length);
  const starts = STARTS.filter(x => said(x.title, x.text));
  return (
    <div className="space-y-6">
      <label className="relative block max-w-md"><span className="sr-only">Chercher un rapport</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher un rapport" className={`${FIELD} w-full py-2 pl-9`} /></label>
      {!q && failed.length > 0 && (
        <section aria-label="À regarder" className="space-y-2">
          <h2 className="text-sm font-semibold text-ink-1">À regarder</h2>
          <ul className={`${CARD} space-y-2`}>
            {failed.map(f => <li key={f.key} className="flex items-start gap-2 text-xs text-ink-2"><AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" aria-hidden="true" /><span><Link to={f.to} translate={f.own ? 'no' : undefined} className="font-semibold text-ink-1 underline wrap-anywhere">{f.name}</Link>{' '}<span>{REASON[f.why] || REASON.other}</span></span></li>)}
          </ul>
        </section>
      )}
      {mine.length > 0 && (
        <Section id="enregistres" title="Rapports enregistrés">
          {mine.map(r => (
            <Card key={r.id} own to={builderHref(r.options, { days: r.options.days, saved: r.id })} icon={r.shared ? Users : FileText} title={r.name}>
              <span>{word(DIMENSIONS, r.options.rows)}</span>{r.options.cols && <>{' × '}<span>{word(DIMENSIONS, r.options.cols)}</span></>}{' · '}{r.options.measures.length > 2 ? <span>{`${r.options.measures.length} mesures`}</span> : r.options.measures.map((m, i) => <React.Fragment key={m}>{i > 0 && ', '}<span>{word(MEASURES, m)}</span></React.Fragment>)}
              {r.shared && <span className="block mt-1">{r.mine ? 'Partagé avec le staff' : <><span>Partagé par</span>{' '}<span translate="no">{r.ownerName || '—'}</span></>}</span>}
            </Card>
          ))}
        </Section>
      )}
      {groups.map(g => <Section key={g.id} id={`groupe-${g.id}`} title={g.label}>{g.list.map(t => <Card key={t} to={`/analytics?tab=${t}`} icon={ICONS[REPORTS[t].icon]} title={REPORTS[t].label}>{REPORTS[t].text}</Card>)}</Section>)}
      {starts.length > 0 && <Section id="departs" title="Tableaux déjà écrits">{starts.map(x => <Card key={x.id} to={builderHref(x.options, { days: x.days })} icon={ICONS[x.icon]} title={x.title}>{x.text}</Card>)}</Section>}
      {!mine.length && !groups.length && !starts.length && <p role="status" className="text-sm text-ink-3">Aucun rapport ne correspond.</p>}
    </div>
  );
}
