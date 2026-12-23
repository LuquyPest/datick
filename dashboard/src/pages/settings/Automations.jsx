import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BellRing, CircleCheckBig, FileClock, FilePen, Hourglass, ListFilter, Loader2, Plus, Radio, Repeat, Search, Smile, Trash2, UserRoundX, Zap } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import useRuleContext from '../../hooks/useRuleContext';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { ACTIONS } from '../../components/rules/shared';
import { BASES } from '../../components/rules/RuleForm';
import { Actions, duration } from '../../components/rules/RulePhrase';
import { DAYS, FREQ } from '../../components/RecurringEditor';

// Réglages → Automatisations → Vue d'ensemble (v18.0, utils/automations.js): everything the space does
// on its own, by the moment it happens. Each line opens the page where it is set, as before.
const MOMENTS = [['open', 'À l\'ouverture d\'un ticket'], ['during', 'Pendant le traitement'], ['time', 'Quand le temps passe'], ['closed', 'Après la fermeture'], ['date', 'À date fixe']];
const hours = x => `Avertit après ${x.warn} h, ferme après ${x.close} h`;
const schedule = x => { const day = x.frequency === 'weekly' ? DAYS[x.weekday] : x.frequency === 'monthly' ? `Le ${x.monthday}` : ''; return <><span>{FREQ.find(f => f[0] === x.frequency)?.[1]}</span>{day && <>, <span>{day}</span></>}, <span className="tabular-nums">{x.time}</span></>; };
// label: its nature · title: its name when nobody typed one · text: what it does, in one line
export const KINDS = {
  rule: { label: 'Règle', icon: Zap, group: 'regles' },
  subjects: { label: 'Classement', icon: ListFilter, group: 'regles', title: 'Classement par sujet et mots-clés', text: x => `${x.count} règle(s) simple(s)` },
  sla: { label: 'SLA', icon: BellRing, group: 'delais', text: x => `Escalade de l'objectif : ${x.levels} niveau(x)` },
  ola: { label: 'SLA', icon: BellRing, group: 'delais', text: x => `Escalade du délai interne de l'équipe : ${x.levels} niveau(x)` },
  inactivity: { label: 'Inactivité', icon: Hourglass, group: 'delais', title: 'Ticket sans aucun message', text: hours },
  urgent: { label: 'Inactivité', icon: Hourglass, group: 'delais', title: 'Ticket urgent sans réponse', text: hours },
  silence: { label: 'Inactivité', icon: UserRoundX, group: 'delais', title: 'Demandeur qui ne répond plus', text: hours },
  reminder: { label: 'Rappel', icon: BellRing, group: 'delais', title: 'Rappel à la personne en charge', text: x => `Après ${x.hours} h sans réponse` },
  resolved: { label: 'Fermeture', icon: CircleCheckBig, group: 'delais', title: 'Fermeture des tickets résolus', text: x => (x.days ? `Après ${x.days} jour(s) sans réponse du demandeur` : 'Jamais fermés tout seuls') },
  survey: { label: 'Enquête', icon: Smile, group: 'delais', title: 'Enquête de satisfaction', text: x => (x.minutes ? <><span>Envoyée après</span> {duration(x.minutes)}</> : 'Envoyée dès la fermeture') },
  retention: { label: 'Conservation', icon: Trash2, group: 'delais', title: 'Conservation des tickets fermés', text: x => (x.mode === 'delete' ? `Supprimés après ${x.months} mois` : `Rendus anonymes après ${x.months} mois`) },
  monitoring: { label: 'Supervision', icon: Radio, group: 'regles', text: () => 'Ouvre un ticket à chaque alerte reçue' },
  recurring: { label: 'Ticket récurrent', icon: Repeat, group: 'dates', text: schedule },
  report: { label: 'Rapport', icon: FileClock, group: 'dates', text: schedule },
};
const on = x => x.active || x.draft;
const VIEWS = [['', 'En service', on], ['regles', 'Règles', x => KINDS[x.kind].group === 'regles'], ['delais', 'SLA et délais', x => KINDS[x.kind].group === 'delais'], ['dates', 'À date fixe', x => KINDS[x.kind].group === 'dates'], ['arretees', 'Désactivées', x => !x.active]];
const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const PILL = 'inline-block px-2 py-0.5 rounded-full text-[11px] font-medium'; // wraps when the text is enlarged to 200 %

const State = ({ x }) => (x.active && x.failures > 0 ? <span className={`${PILL} bg-red-500/10 text-red-400`}>{`${x.failures} échec(s)`}</span>
  : x.draft ? <span className={`${PILL} bg-amber-500/10 text-amber-400`}>À publier</span>
    : x.active ? <span className={`${PILL} bg-emerald-500/10 text-emerald-400`}>Active</span> : <span className={`${PILL} bg-overlay/6 text-ink-3`}>Inactive</span>);

function Summary({ x, ctx }) {
  if (x.kind !== 'rule') return KINDS[x.kind].text(x);
  const t = x.rule.timer;
  return <>{x.moment === 'time' && t && <>{duration(t.minutes)} <span>{t.direction === 'before' ? 'avant' : 'après'}</span> <span>{BASES.find(b => b[0] === t.basis)?.[1]}</span>{' : '}</>}<Actions list={x.rule.actions} ctx={ctx} /></>;
}

// What waits for someone: the last failure of a rule, a draft never published
function Attention({ items }) {
  const failed = items.filter(x => x.active && x.failures > 0), drafts = items.filter(x => x.draft);
  if (!failed.length && !drafts.length) return null;
  const card = (key, icon, title, text, href, label) => (
    <li key={key} className="flex flex-wrap items-center gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3">
      {icon}
      <div className="flex-1 min-w-48 text-xs text-ink-3"><p className="text-sm font-semibold text-ink-1">{title}</p><p>{text}</p></div>
      <Link to={href} className={SECONDARY}>{label}</Link>
    </li>
  );
  return (
    <section aria-label="À regarder"><ul className="grid gap-3 lg:grid-cols-2">
      {failed.map(x => card(`f${x.id}`, <AlertTriangle size={18} className="shrink-0 text-red-400" aria-hidden="true" />, <span translate="no">{x.name}</span>,
        <><span>{`${x.failures} échec(s)`}</span>{x.lastFailure && <>{' : '}<span>{ACTIONS.find(a => a[0] === x.lastFailure.action)?.[1] || x.lastFailure.action}</span></>}</>, x.href, 'Voir pourquoi'))}
      {drafts.map(x => card(`d${x.id}`, <FilePen size={18} className="shrink-0 text-amber-400" aria-hidden="true" />, <span translate="no">{x.name}</span>, x.active ? 'Un brouillon attend à côté de la version publiée.' : 'Un brouillon attend d\'être publié.', x.href, 'Relire et publier'))}
    </ul></section>
  );
}

const TH = 'px-4 py-2 text-left text-[11px] font-semibold text-ink-3', TD = 'sm:px-4 sm:py-3 text-xs text-ink-2 align-middle';
function Moment({ title, items, ctx }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
      <div className="rounded-2xl border border-overlay/6 bg-surface-card overflow-hidden">
        <table className="block sm:table w-full sm:table-fixed">
          <thead className="hidden sm:table-header-group"><tr className="border-b border-overlay/6">
            <th scope="col" className={TH}>Automatisation</th><th scope="col" className={`${TH} w-32 hidden lg:table-cell`}>Nature</th><th scope="col" className={`${TH} w-36 whitespace-nowrap hidden md:table-cell`}>7 derniers jours</th><th scope="col" className={`${TH} w-40 hidden md:table-cell`}>Dernier passage</th><th scope="col" className={`${TH} w-32`}>État</th>
          </tr></thead>
          <tbody className="block sm:table-row-group">
            {items.map(x => {
              const k = KINDS[x.kind], Icon = k.icon;
              return (
                <tr key={x.id} className="flex flex-wrap items-center gap-2 p-3 sm:p-0 sm:table-row border-t border-overlay/5 first:border-t-0 hover:bg-overlay/3">
                  <th scope="row" className={`${TD} w-full sm:w-auto text-left font-normal`}>
                    <span className="flex items-center gap-3">
                      <Icon size={17} className="shrink-0 text-primary-light" aria-hidden="true" />
                      <span className="min-w-0"><Link to={x.href} translate={x.name ? 'no' : undefined} className="text-sm font-semibold text-ink-1 hover:text-primary-light hover:underline wrap-anywhere">{x.name || k.title}</Link>
                        <span className="block text-ink-3 line-clamp-2 wrap-anywhere"><Summary x={x} ctx={ctx} /></span></span>
                    </span>
                  </th>
                  <td className={`${TD} hidden lg:table-cell`}>{k.label}</td>
                  <td className={`${TD} hidden md:table-cell tabular-nums`}>{x.week === null ? <span className="text-ink-3">Non compté</span> : x.week ? <Link to={`/reglages/journal-automatisations?automation=${encodeURIComponent(x.id)}&days=7`} className="text-primary-light hover:underline">{`${x.week} ticket(s)`}</Link> : 'Aucun'}</td>
                  <td className={`${TD} hidden md:table-cell`}>{x.lastAt ? <time>{fmtDate(x.lastAt)}</time> : x.nextAt ? <><span>Prochain :</span> <time>{fmtDate(x.nextAt)}</time></> : <span className="text-ink-3">{x.week === null ? '—' : 'Jamais'}</span>}</td>
                  <td className={`${TD} ml-8 sm:ml-0`}><State x={x} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Automations() {
  const [items, setItems] = useState(null);
  const [params, setParams] = useSearchParams();
  const ctx = useRuleContext();
  useEffect(() => { api.get('/automations').then(r => setItems(r.data.automations || [])).catch(() => setItems(false)); }, []);
  if (items === null) return <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (items === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const q = params.get('q') || '', view = VIEWS.find(v => v[0] === params.get('vue')) || VIEWS[0];
  const set = (k, v) => setParams(p => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const known = items.filter(x => KINDS[x.kind]);
  const shown = known.filter(x => view[2](x) && plain(`${x.name || ''} ${KINDS[x.kind].title || ''} ${KINDS[x.kind].label}`).includes(plain(q).trim()));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search size={13} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-4 pointer-events-none" />
          <input value={q} onChange={e => set('q', e.target.value)} placeholder="Chercher une automatisation" aria-label="Chercher une automatisation" className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg pl-8 pr-3 py-2 text-xs focus:outline-hidden focus:border-primary" />
        </div>
        <div role="group" aria-label="Filtrer" className="flex flex-wrap gap-1.5">
          {VIEWS.map(v => <button key={v[0]} type="button" aria-pressed={v === view} onClick={() => set('vue', v[0])} className={`px-3 py-2 rounded-lg text-xs border ${v === view ? 'border-primary/50 bg-primary/10 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{v[1]}</button>)}
        </div>
        <Link to="/reglages/modeles" className={`${PRIMARY} ml-auto`}><Plus size={13} aria-hidden="true" />Nouvelle automatisation</Link>
      </div>
      {!q && !view[0] && <Attention items={known} />}
      <p role="status" className="sr-only">{`${shown.length} automatisation(s)`}</p>
      {!shown.length && <p className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-10 text-center text-sm text-ink-3">Rien ne correspond.</p>}
      {MOMENTS.map(([id, title]) => { const list = shown.filter(x => x.moment === id); return list.length > 0 && <Moment key={id} title={title} items={list} ctx={ctx} />; })}
    </div>
  );
}
