import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Loader2, Plus } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { translateText } from '../../i18n';
import DataList, { eachRow } from '../DataList';
import { PRIMARY } from '../RecordPage';
import { CARD, PILL } from '../sla/shared';
import { SENDINGS } from './catalog';
import { ICONS, KIND, REASON, RESULT, contentOf, rhythm } from './shared';

// Analytiques → Rapports programmés (v19.1; v5.6 for the sending itself, utils/scheduledReports.js): what
// leaves by itself, when, to whom and what became of the last one. Each opens alone on its page.
const LIST = '/analytics/programmes';
const Last = ({ last }) => (last ? <><span className={`${PILL} ${RESULT[last.result][1]}`}>{RESULT[last.result][0]}</span>{' '}<time className="text-ink-3">{fmtDate(last.at)}</time>{last.reason && <span className="block text-ink-3">{REASON[last.reason] || REASON.other}</span>}</> : <span className="text-ink-3">Jamais envoyé</span>);
const COLUMNS = [
  { id: 'name', label: 'Rapport', text: r => r.name, render: r => <span translate="no" className="wrap-anywhere">{r.name}</span> },
  { id: 'content', label: 'Contenu', text: r => `${translateText(contentOf(r))} ${r.format.toUpperCase()}`, render: r => <><span>{contentOf(r)}</span>{' · '}<span>{r.format.toUpperCase()}</span></> },
  { id: 'when', label: 'Prochain envoi', sort: r => (r.active && r.nextRunAt ? new Date(r.nextRunAt).getTime() : null), text: r => (r.active ? fmtDate(r.nextRunAt) : translateText('En pause')), render: r => (r.active ? <><time>{fmtDate(r.nextRunAt)}</time><span className="block text-ink-3">{rhythm(r)}</span></> : <span className={`${PILL} bg-overlay/6 text-ink-2`}>En pause</span>) },
  { id: 'to', label: 'Destinataires', text: r => r.recipients.join(', '), render: r => <span translate="no" className="wrap-anywhere">{r.recipients.length > 2 ? `${r.recipients.slice(0, 2).join(', ')} +${r.recipients.length - 2}` : r.recipients.join(', ')}</span> },
  { id: 'last', label: 'Dernier envoi', sort: r => (r.last ? new Date(r.last.at).getTime() : null), text: r => (r.last ? `${translateText(RESULT[r.last.result][0])} ${fmtDate(r.last.at)}` : ''), render: r => <Last last={r.last} /> },
  { id: 'owner', label: 'Auteur', off: true, text: r => r.ownerName || '', render: r => <span translate="no">{r.ownerName}</span> },
];
const FILTERS = [
  { id: 'state', label: 'État', options: [{ value: 'on', label: 'Actif' }, { value: 'off', label: 'En pause' }], match: (r, v) => r.active === (v === 'on') },
  { id: 'last', label: 'Dernier envoi', options: [{ value: 'bad', label: 'Échec' }, { value: 'none', label: 'Jamais envoyé' }], match: (r, v) => (v === 'none' ? !r.last : !!r.last && r.last.result !== 'done') },
];
const OTHERS = {
  weekly: ['Les 7 derniers jours, dans un salon Discord, chaque lundi à 9 h.', '/analytics?tab=weekly', '/reglages/salons?partie=rapports'],
  monthly: ['Le PDF du mois écoulé, dans un salon Discord, le 1er du mois à 9 h.', '/analytics?tab=monthly', '/reglages/salons?partie=rapports'],
  org: ['Le PDF de chaque organisation, à son responsable, le 1er du mois à 9 h.', null, '/organisations'],
};

export default function Scheduled({ founder }) {
  const [d, setD] = useState(null);
  const load = () => api.get('/analytics/scheduled').then(r => setD(Array.isArray(r.data?.reports) ? r.data : false)).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  if (d === null) return <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (d === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const turn = active => async rows => { try { await eachRow(rows.filter(r => r.active !== active), r => api.put(`/analytics/scheduled/${r.id}`, { ...r, active })); } finally { await load(); } };
  const actions = [{ id: 'pause', label: 'Mettre en pause', run: turn(false) }, { id: 'resume', label: 'Reprendre', run: turn(true) }];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <p className="flex-1 min-w-60 max-w-3xl text-sm text-ink-3">Un rapport part tout seul par e-mail, avec les chiffres que son auteur a le droit de voir.</p>
        <Link to={`${LIST}/nouveau`} className={PRIMARY}><Plus size={13} aria-hidden="true" />Programmer un rapport</Link>
      </div>
      {!d.mail && <p role="status" className={`${CARD} flex items-start gap-2 text-xs text-ink-2`}><AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" aria-hidden="true" /><span><span>L'e-mail de l'instance n'est pas réglé : aucun rapport ne peut partir.</span>{' '}<span className="text-ink-3">Il se règle dans Instance → Santé.</span></span></p>}
      {d.reports.length > 0 && <DataList id="scheduledreports" label="Rapports programmés" rows={d.reports} columns={COLUMNS} filters={FILTERS} actions={actions} href={r => `${LIST}/${r.id}`} defaultSort="when:asc" searchLabel="Nom ou destinataire" />}
      <section aria-labelledby="envois-prets" className="space-y-3">
        <h2 id="envois-prets" className="text-sm font-semibold text-ink-1">Envois déjà écrits</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {SENDINGS.map(x => { const Icon = ICONS[x.icon]; return <li key={x.id}><Link to={`${LIST}/nouveau?modele=${x.id}`} className="h-full flex gap-3.5 rounded-2xl border border-overlay/6 bg-surface-card p-4 hover:border-overlay/20"><Icon size={19} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" /><span><span className="block text-sm font-semibold text-ink-1">{x.title}</span>{' '}<span className="block mt-1 text-xs text-ink-3">{x.text}</span></span></Link></li>; })}
        </ul>
      </section>
      {founder && d.others.length > 0 && (
        <section aria-labelledby="envois-reglages" className="space-y-3">
          <h2 id="envois-reglages" className="text-sm font-semibold text-ink-1">Réglés ailleurs</h2>
          <ul className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">
            {d.others.map(o => { const [text, see, set] = OTHERS[o.kind]; return (
              <li key={o.kind} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-xs">
                <div className="flex-1 basis-64 min-w-0"><h3 className="text-sm font-semibold text-ink-1">{KIND[o.kind]}</h3><p className="text-ink-3">{text}</p></div>
                <div className="min-w-44 text-ink-2">{o.active ? <><p>{o.kind === 'org' ? `${o.count} organisation(s)` : 'Actif'}</p><p><Last last={o.last} /></p></> : <span className={`${PILL} bg-overlay/6 text-ink-2`}>Pas activé</span>}</div>
                <div className="flex gap-4">{see && <Link to={see} aria-label={`Voir : ${translateText(KIND[o.kind])}`} className="py-1 text-primary-light hover:underline">Voir</Link>}<Link to={set} aria-label={`Régler : ${translateText(KIND[o.kind])}`} className="py-1 text-primary-light hover:underline">Régler</Link></div>
              </li>
            ); })}
          </ul>
        </section>
      )}
    </div>
  );
}
