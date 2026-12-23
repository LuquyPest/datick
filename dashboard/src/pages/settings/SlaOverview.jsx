import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BellOff, CalendarClock, CalendarX2, CircleHelp, Copy, Loader2, Plus, Target } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { fmtMinutes } from '../../components/SlaBadge';
import { CARD, Criteria, Delays, OBJECTIVE, StateOf, TD, TH, pct, rateCls, short } from '../../components/sla/shared';

// Réglages → SLA et horaires → Vue d'ensemble (v19.0, utils/slaBoard.js): what is held, missed or about to be,
// and what asks for a decision. Each line opens the page where it is set.
const OBJ = '/reglages/objectifs-sla', CAL = '/reglages/horaires';
const ATTENTION = {
  none: [Target, () => 'Aucun objectif actif', () => 'Les tickets n\'ont pas d\'échéance.', () => ['/reglages/modeles-sla', 'Choisir un modèle']],
  uncovered: [CircleHelp, a => `${a.count} ticket(s) ouvert(s) sans objectif`, () => 'Aucun objectif ne les prend : la ligne « Toutes les autres » les couvrirait.', () => [OBJ, 'Compléter le tableau']],
  no_calendar: [CalendarClock, () => 'L\'espace n\'a pas d\'horaires', () => 'Les objectifs en heures ouvrées comptent jour et nuit.', () => [CAL, 'Choisir ses horaires']],
  calendar_empty: [CalendarX2, null, () => 'Ce calendrier est utilisé, mais aucune heure n\'y est ouverte.', a => [`${CAL}/${a.id}`, 'Écrire les heures']],
  holidays: [CalendarX2, null, () => 'Aucun jour fermé au-delà des deux prochains mois : un jour férié compterait comme un jour ouvré.', a => [`${CAL}/${a.id}`, 'Ajouter les jours fériés']],
  shadowed: [Copy, null, a => <><span>Jamais choisi : il a les mêmes critères que</span>{' '}<span translate="no">{a.by}</span></>, a => [`${OBJ}/${a.id}?partie=tickets`, 'Revoir ses critères']],
  silent: [BellOff, null, a => `${a.count} dépassement(s) en 30 jours, et personne n'est prévenu.`, a => [`${OBJ}/${a.id}`, 'Ajouter une escalade']],
};

const Figure = ({ label, value, cls = 'text-ink-1', children }) => <li className={CARD}><p className="text-xs text-ink-3">{label}</p><p className={`mt-1 text-2xl font-bold tabular-nums ${cls}`}>{value}</p><p className="mt-1 text-xs text-ink-3">{children}</p></li>;
const Open = ({ r }) => (r.open ? <span className="flex flex-wrap gap-x-2 tabular-nums"><span>{r.open}</span>{r.soon > 0 && <span className="text-amber-400">{`${r.soon} bientôt`}</span>}{r.late > 0 && <span className="text-red-400">{`${r.late} dépassé(s)`}</span>}</span> : <span className="text-ink-3">Aucun</span>);
const Held = ({ m, to }) => <Link to={to} className="hover:underline"><strong className={`font-semibold ${rateCls(m.rate)}`}>{pct(m.rate)}</strong>{m.missed > 0 && <>{' '}<span className="text-ink-3">{`${m.missed} dépassé(s)`}</span></>}</Link>;

function Table({ title, first, rows, month = true }) {
  if (!rows.length) return null;
  return (
    <section aria-label={title} className="space-y-2">
      <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
      <div className="rounded-2xl border border-overlay/6 bg-surface-card overflow-hidden">
        <table className="block sm:table w-full sm:table-fixed">
          <thead className="hidden sm:table-header-group"><tr className="border-b border-overlay/6"><th scope="col" className={TH}>{first}</th><th scope="col" className={`${TH} w-56`}>Tickets ouverts</th>{month && <th scope="col" className={`${TH} w-44`}>Tenu sur 30 jours</th>}</tr></thead>
          <tbody className="block sm:table-row-group">
            {rows.map(r => (
              <tr key={r.key} className="block sm:table-row px-4 py-3 sm:p-0 border-t border-overlay/5 first:border-t-0 hover:bg-overlay/3">
                <th scope="row" className={`${TD} block sm:table-cell text-left font-normal`}><Link to={r.to} translate={r.own ? 'no' : undefined} className="text-sm font-semibold text-ink-1 hover:text-primary-light hover:underline wrap-anywhere">{r.name}</Link><span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-ink-3">{r.said}</span></th>
                <td className={`${TD} flex justify-between gap-3 py-1 sm:table-cell`}><span className="sm:hidden text-ink-3">Tickets ouverts</span><Open r={r} /></td>
                {month && <td className={`${TD} flex justify-between gap-3 py-1 sm:table-cell`}><span className="sm:hidden text-ink-3">Tenu sur 30 jours</span><span><Held m={r.month} to={`/reglages/historique-sla?policy=${r.key}&days=30`} /></span></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Watch({ list }) {
  return (
    <section aria-label="Tickets à regarder" className="space-y-2">
      <h2 className="text-sm font-semibold text-ink-1">Tickets à regarder</h2>
      {list.length ? (
        <ul className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">
          {list.map(t => (
            <li key={t.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-xs hover:bg-overlay/3">
              <span className="flex-1 basis-56 min-w-0"><Link to={`/tickets/${t.id}`} className="text-sm font-semibold text-ink-1 hover:text-primary-light after:absolute after:inset-0"><span>{`#${t.id}`}</span>{t.subject && <>{' '}<span translate="no" className="wrap-anywhere">{t.subject}</span></>}</Link>
                <span className="block text-ink-3">{t.people.length ? <span translate="no">{t.people.join(', ')}</span> : <span>Sans personne attribuée</span>}{t.team && <>{' · '}<span translate="no">{t.team}</span></>}</span></span>
              <span className="text-ink-2">{OBJECTIVE[t.objective]}</span>
              <StateOf state={t.state} />
              <span className="w-32 text-ink-2 tabular-nums">{t.state === 'breached' ? `${fmtMinutes(t.minutes)} de retard` : `${fmtMinutes(t.minutes)} restant(s)`}</span>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-6 text-center text-sm text-ink-3">Aucun délai n'est dépassé ni près de l'être.</p>}
    </section>
  );
}

export default function SlaOverview() {
  const [d, setD] = useState(null), [orgs, setOrgs] = useState([]);
  useEffect(() => {
    api.get('/sla/overview').then(r => setD(r.data?.total ? r.data : false)).catch(() => setD(false));
    api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => null);
  }, []);
  if (d === null) return <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (d === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const attention = d.attention.filter(a => ATTENTION[a.kind]);
  return (
    <div className="space-y-6">
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Figure label="Bientôt dépassés" value={d.total.soon} cls={d.total.soon ? 'text-amber-400' : 'text-ink-1'}>{`sur ${d.total.open} ticket(s) ouvert(s)`}</Figure>
        <Figure label="Dépassés" value={d.total.late} cls={d.total.late ? 'text-red-400' : 'text-ink-1'}>{`sur ${d.total.open} ticket(s) ouvert(s)`}</Figure>
        <Figure label="Tenus sur 30 jours" value={pct(d.month.rate)} cls={rateCls(d.month.rate)}><Link to="/reglages/historique-sla?kind=breach&days=30" className="hover:underline">{`${d.month.missed} dépassé(s), dont ${d.month.justified} justifié(s)`}</Link></Figure>
        <Figure label="Support" value={!d.calendar || d.calendar.openNow ? 'Ouvert' : 'Fermé'}>{d.calendar ? <><Link to={`${CAL}/${d.calendar.id}`} translate="no" className="hover:underline">{d.calendar.name}</Link>{!d.calendar.openNow && d.calendar.nextOpening && <>{' · '}<span>Réouverture :</span>{' '}<time>{fmtDate(d.calendar.nextOpening, { weekday: 'long', hour: '2-digit', minute: '2-digit' })}</time></>}</> : <Link to={CAL} className="hover:underline">Tout le temps, sans horaires</Link>}</Figure>
      </ul>
      {attention.length > 0 && (
        <section aria-label="À régler" className="space-y-2"><h2 className="text-sm font-semibold text-ink-1">À régler</h2><ul className="grid gap-3 lg:grid-cols-2">
          {attention.map(a => {
            const [Icon, title, text, action] = ATTENTION[a.kind], [to, label] = action(a);
            return (
              <li key={`${a.kind}${a.id || ''}`} className="flex flex-wrap items-center gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3">
                <Icon size={18} className="shrink-0 text-amber-400" aria-hidden="true" />
                <div className="flex-1 min-w-48 text-xs text-ink-3"><p className="text-sm font-semibold text-ink-1">{title ? title(a) : <span translate="no" className="wrap-anywhere">{a.name}</span>}</p><p>{text(a)}</p></div>
                <Link to={to} className={SECONDARY}>{label}</Link>
              </li>
            );
          })}
        </ul></section>
      )}
      <Watch list={d.watch} />
      <div className="flex flex-wrap items-center justify-end gap-2 -mb-3"><Link to="/reglages/essai-sla" className={SECONDARY}>Essayer sur un ticket</Link><Link to="/reglages/modeles-sla" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvel objectif</Link></div>
      <Table title="Objectifs" first="Objectif" rows={d.policies.map(p => ({ ...p, key: String(p.id), own: true, to: `${OBJ}/${p.id}`, said: <>{!p.active && <span>(inactif)</span>}<Criteria conditions={p.conditions} orgs={orgs} /><Delays p={p} />{!p.levels && p.active && <span className="inline-flex items-center gap-1"><AlertTriangle size={11} aria-hidden="true" /><span>Sans escalade</span></span>}</> }))} />
      <Table title="Délais internes des équipes" first="Équipe" rows={d.teams.map(t => ({ ...t, key: `equipe-${t.id}`, own: true, to: `${OBJ}/equipe-${t.id}`, said: <span>{`${short(t.olaMinutes)} après l'arrivée du ticket`}</span> }))} />
      <Table title="Délais des statuts" first="Statut" month={false} rows={d.statuses.map(s => ({ ...s, key: s.key, own: !s.builtin, name: s.label, to: `/reglages/workflow?statut=${encodeURIComponent(s.key)}`, said: <><span>{`${s.hours} h dans ce statut`}</span>{d.subjects.length > 0 && <span>{`Autre délai pour ${d.subjects.length} sujet(s)`}</span>}</> }))} />
    </div>
  );
}
