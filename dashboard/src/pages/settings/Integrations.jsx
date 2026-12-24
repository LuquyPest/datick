import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Loader2, ScrollText } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { KindName, StateBadge } from '../../components/Connections';
import { SECONDARY } from '../../components/RecordPage';
import { GROUPS, KINDS, trouble, withStep } from '../../utils/integrations';

// Réglages → Autres outils → Vue d'ensemble (v20.3, utils/integrations.js): what the space is connected to,
// its real state, its last exchange, and what is to be repaired. Each line opens the page where it is set.
function Attention({ items }) {
  if (!items.length) return null;
  return (
    <section aria-label="À regarder"><ul className="grid gap-3 lg:grid-cols-2">
      {items.map(x => {
        const t = trouble(x);
        return (
          <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3">
            <AlertTriangle size={18} className={`shrink-0 ${x.state === 'failed' ? 'text-red-400' : 'text-amber-400'}`} aria-hidden="true" />
            <div className="flex-1 min-w-48 text-xs text-ink-3"><p className="text-sm font-semibold text-ink-1"><KindName kind={x.kind} name={x.name} />{' : '}<span className="font-medium">{t.title}</span></p><p>{t.fix}</p></div>
            <Link to={withStep(x.href, t.step)} className={SECONDARY}>{x.state === 'failed' ? 'Réparer' : 'Regarder'}</Link>
          </li>
        );
      })}
    </ul></section>
  );
}

const TH = 'px-4 py-2 text-left text-[11px] font-semibold text-ink-3', TD = 'sm:px-4 sm:py-3 text-xs text-ink-2 align-middle';
function Group({ title, items }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
      <div className="rounded-2xl border border-overlay/6 bg-surface-card overflow-hidden">
        <table className="block sm:table w-full sm:table-fixed">
          <thead className="hidden sm:table-header-group"><tr className="border-b border-overlay/6">
            <th scope="col" className={TH}>Branchement</th><th scope="col" className={`${TH} w-44 hidden md:table-cell`}>Dernier échange</th><th scope="col" className={`${TH} w-32 hidden lg:table-cell`}>7 derniers jours</th><th scope="col" className={`${TH} w-40`}>État</th>
          </tr></thead>
          <tbody className="block sm:table-row-group">
            {items.map(x => {
              const Icon = KINDS[x.kind].icon;
              return (
                <tr key={x.id} className="flex flex-wrap items-center gap-2 p-3 sm:p-0 sm:table-row border-t border-overlay/5 first:border-t-0 hover:bg-overlay/3">
                  <th scope="row" className={`${TD} w-full sm:w-auto text-left font-normal`}><span className="flex items-center gap-3"><Icon size={17} className="shrink-0 text-primary-light" aria-hidden="true" />
                    <span className="min-w-0"><Link to={x.href} className="text-sm font-semibold text-ink-1 hover:text-primary-light hover:underline wrap-anywhere"><KindName kind={x.kind} name={x.name} /></Link>{x.count > 0 && <span className="block text-ink-3">{`${x.count} clé(s) en service`}</span>}</span></span></th>
                  <td className={`${TD} hidden md:table-cell`}>{x.at ? <time>{fmtDate(x.at)}</time> : <span className="text-ink-3">Jamais</span>}</td>
                  <td className={`${TD} hidden lg:table-cell tabular-nums`}>{x.week ? <Link to={`/reglages/echanges?connector=${encodeURIComponent(x.id)}&days=7`} className="text-primary-light hover:underline">{`${x.week} échange(s)`}</Link> : 'Aucun'}</td>
                  <td className={`${TD} ml-8 sm:ml-0`}><StateBadge state={x.state} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Integrations() {
  const [items, setItems] = useState(null);
  useEffect(() => { api.get('/integrations').then(r => setItems(r.data.integrations || [])).catch(() => setItems(false)); }, []);
  if (items === null) return <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (items === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const known = items.filter(x => KINDS[x.kind]), on = known.filter(x => x.state !== 'off'), off = known.filter(x => x.state === 'off');
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="flex-1 min-w-48 text-sm text-ink-3">{`${on.length} branchement(s), dont ${on.filter(x => x.state === 'failed').length} en échec`}</p>
        <Link to="/reglages/echanges" className={SECONDARY}><ScrollText size={13} aria-hidden="true" />Voir les échanges</Link>
      </div>
      <Attention items={on.filter(x => trouble(x) && ['failed', 'watch'].includes(x.state))} />
      {!on.length && <p className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-8 text-center text-sm text-ink-3">Rien n'est encore branché. Choisis ci-dessous par où commencer : chaque branchement se fait étape par étape.</p>}
      {GROUPS.map(([id, title]) => { const list = on.filter(x => x.group === id); return list.length > 0 && <Group key={id} title={title} items={list} />; })}
      {off.length > 0 && <section aria-label="À brancher" className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-1">À brancher</h2>
        <ul className="flex flex-wrap gap-2">{off.map(x => { const Icon = KINDS[x.kind].icon; return <li key={x.id}><Link to={x.href} className={SECONDARY}><Icon size={13} aria-hidden="true" /><KindName kind={x.kind} name={x.name} /></Link></li>; })}
          {!known.some(x => x.kind === 'monitoring') && <li><Link to="/reglages/supervision" className={SECONDARY}><KINDS.monitoring.icon size={13} aria-hidden="true" /><KindName kind="monitoring" /></Link></li>}
          {!known.some(x => x.kind === 'extension') && <li><Link to="/reglages/extensions" className={SECONDARY}><KINDS.extension.icon size={13} aria-hidden="true" /><KindName kind="extension" /></Link></li>}</ul>
      </section>}
    </div>
  );
}
