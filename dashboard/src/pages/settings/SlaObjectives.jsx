import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, BellRing, ChevronRight, Loader2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { translateText } from '../../i18n';
import { ask } from '../../utils/ask';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { TABLES } from '../../components/sla/templates';
import { CARD, Criteria, Delays, Duration, EMPTY_C, FIELD, TIMES, short } from '../../components/sla/shared';

// Réglages → SLA et horaires → Objectifs (v5.1, utils/slaPolicies.js; v19.0: every time limit of the space on one
// page). The objectives that only depend on the priority are a table (v16.0); each other one, and the
// internal limit of each team, opens alone on its page (pages/ObjectivePage.jsx). The limits per status
// and per subject stay where a status and a subject are set: they are read here.
const ALL = 'all', PAGE = '/reglages/objectifs-sla';
// The name an objective gets when the table creates it: saved, so written in the language of the interface
const NAMES = { urgent: 'Priorité urgente', normal: 'Priorité normale', low: 'Priorité basse', [ALL]: 'Toutes priorités' };
// The row of the table an objective belongs to: one priority or none, and no other criterion
const rowOf = p => {
  const c = { ...EMPTY_C, ...p.conditions };
  if (c.types.length || c.subjects.length || c.channels.length || c.organizations.length || c.priorities.length > 1) return null;
  return c.priorities[0] || ALL;
};
const bodyOf = p => ({ name: p.name, ttoMinutes: p.ttoMinutes, ttrMinutes: p.ttrMinutes, nrtMinutes: p.nrtMinutes ?? null, businessHours: p.businessHours, active: p.active, conditions: p.conditions, escalations: p.escalations || [] });

// One line per priority, the three delays side by side; saved in one go
const ROWS = [['urgent', 'Urgente'], ['normal', 'Normale'], ['low', 'Basse'], [ALL, 'Toutes les autres']];
function PriorityTable({ byRow, busy, onSave, filled }) {
  const start = () => Object.fromEntries(ROWS.map(([k]) => { const p = byRow[k]; return [k, { ttoMinutes: p?.ttoMinutes || null, nrtMinutes: p?.nrtMinutes || null, ttrMinutes: p?.ttrMinutes || null, businessHours: p ? p.businessHours : true }]; }));
  const [was] = useState(start);
  // A ready-made table (« modele » in the address): written over, saved only on « Enregistrer le tableau »
  const [v, setV] = useState(() => (filled ? Object.fromEntries(ROWS.map(([k]) => [k, { ...filled[k] }])) : was));
  const set = (k, f, x) => setV(o => ({ ...o, [k]: { ...o[k], [f]: x } }));
  const changed = ROWS.map(([k]) => k).filter(k => JSON.stringify(v[k]) !== JSON.stringify(was[k]));
  useLeaveGuard(changed.length > 0);
  // An objective needs a first response or a resolution (server rule); an emptied line removes it
  const wrong = changed.filter(k => !v[k].ttoMinutes && !v[k].ttrMinutes && v[k].nrtMinutes);
  return (
    <section className={CARD} aria-label="Délais par priorité">
      <div className="@container space-y-2">
      <h2 className="text-sm font-semibold text-ink-1">Délais par priorité</h2>
      {filled && changed.length > 0 && <p className="text-xs text-amber-400">Le modèle est écrit dans le tableau : rien ne change avant « Enregistrer le tableau ».</p>}
      <div className="hidden @min-[50rem]:grid grid-cols-[6.5rem_1fr_1fr_1fr_4.5rem_7.5rem] gap-3 text-[11px] font-semibold text-ink-3" aria-hidden="true">
        <span>Priorité</span>{TIMES.map(([f, l]) => <span key={f}>{l}</span>)}<span>Décompte</span><span />
      </div>
      <ul className="divide-y divide-overlay/6">
        {ROWS.map(([k, label]) => {
          const p = byRow[k];
          return (
            <li key={k} className="py-2.5">
              <div className="grid gap-x-3 gap-y-2 @min-[50rem]:grid-cols-[6.5rem_1fr_1fr_1fr_4.5rem_7.5rem] @min-[50rem]:items-center">
                <span className="text-xs font-semibold text-ink-1 flex flex-wrap items-center gap-1.5"><span>{label}</span>{p && !p.active && <span className="text-[11px] font-normal text-ink-3">(inactif)</span>}</span>
                {TIMES.map(([f, l]) => (
                  <div key={f} className="flex flex-wrap items-center justify-between @min-[50rem]:justify-start gap-1">
                    <span className="@min-[50rem]:hidden text-xs text-ink-3" aria-hidden="true">{l}</span>
                    <Duration label={l} of={label} hideLabel value={v[k][f]} onChange={x => set(k, f, x)} />
                  </div>
                ))}
                <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={v[k].businessHours} onChange={e => set(k, 'businessHours', e.target.checked)} className="accent-primary" /><span>Ouvré</span><span className="sr-only">{label}</span></label>
                {p ? (
                  <Link to={`${PAGE}/${p.id}?partie=${(p.escalations || []).length ? 'niveau:0' : 'delais'}`} className="justify-self-start inline-flex items-center gap-1 py-1 text-xs text-primary-light hover:underline">
                    <span>Escalade</span><span>{(p.escalations || []).length}</span><span className="sr-only">{label}</span>
                  </Link>
                ) : <span className="text-[11px] text-ink-3">{k === ALL ? 'Aucun objectif' : 'Comme les autres'}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      {wrong.length > 0 && <p role="alert" className="text-xs text-red-400">Donne aussi un délai de prise en charge ou de résolution : la prochaine réponse ne suffit pas seule.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !changed.length || wrong.length > 0} onClick={() => onSave(changed.map(k => [k, v[k]]))} className={PRIMARY}>Enregistrer le tableau</button>
        {changed.length > 0 && <button type="button" onClick={() => setV(was)} className={SECONDARY}>Annuler</button>}
        <p className="text-[11px] text-ink-3">Une ligne vide suit « Toutes les autres ». Ouvré : le temps ne compte que pendant les heures d'ouverture.</p>
      </div>
      </div>
    </section>
  );
}

const Line = ({ to, name, children, aside }) => (
  <li className="relative flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-overlay/3">
    <div className="min-w-0 flex-1 basis-60 space-y-1">
      <h3 className="text-sm font-semibold text-ink-1"><Link to={to} translate="no" className="after:absolute after:inset-0 hover:text-primary-light wrap-anywhere">{name}</Link></h3>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">{children}</div>
    </div>
    {aside}<ChevronRight size={15} className="shrink-0 text-ink-4" aria-hidden="true" />
  </li>
);
const Bell = ({ n }) => n > 0 && <span className="inline-flex items-center gap-1"><BellRing size={12} aria-hidden="true" /><span>{`${n} niveau(x) d'escalade`}</span></span>;
const LISTBOX = 'rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/6';
const Title = ({ id, title, text, children }) => <div className="flex flex-wrap items-end gap-3"><div className="flex-1 min-w-60"><h2 id={id} className="text-sm font-semibold text-ink-1 scroll-mt-6">{title}</h2><p className="text-xs text-ink-3">{text}</p></div>{children}</div>;

export default function SlaObjectives() {
  const navigate = useNavigate(), { hash } = useLocation(), [params, setParams] = useSearchParams();
  const [list, setList] = useState(null), [more, setMore] = useState({ teams: [], orgs: [], statuses: [], subjects: [], ready: false });
  const [busy, setBusy] = useState(false), [key, setKey] = useState(0), choose = useRef(null);
  useEffect(() => {
    api.get('/sla-policies').then(r => setList(r.data.policies || [])).catch(() => setList(false));
    const get = (url, d) => api.get(url).then(r => r.data).catch(() => d);
    Promise.all([get('/teams', []), get('/organizations', []), get('/sla/overview', {})]).then(([teams, orgs, o]) => setMore({ teams: Array.isArray(teams) ? teams : [], orgs: Array.isArray(orgs) ? orgs : [], statuses: o.statuses || [], subjects: o.subjects || [], ready: true }));
  }, []);
  const shown = !!list && more.ready;
  useEffect(() => { if (shown && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }); if (shown && params.get('choisir') === 'equipe') choose.current?.focus({ preventScroll: true }); }, [shown, hash]); // eslint-disable-line react-hooks/exhaustive-deps
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (list === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const model = params.get('modele'), filled = Object.hasOwn(TABLES, model || '') ? TABLES[model] : null;
  const run = async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); setList(r.data.policies); toast.success(ok); if (filled) setParams({}, { replace: true }); setKey(k => k + 1); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  // The table takes the first objective of each line, active ones first; anything else is in the list
  const byRow = {};
  for (const p of [...list].sort((a, b) => Number(b.active) - Number(a.active))) { const k = rowOf(p); if (k && !byRow[k]) byRow[k] = p; }
  const inTable = new Set(Object.values(byRow).map(p => p.id)), others = list.filter(p => !inTable.has(p.id));
  const move = (p, d) => {
    const ids = list.map(x => x.id), next = others[others.indexOf(p) + d];
    if (!next) return;
    const i = ids.indexOf(p.id), j = ids.indexOf(next.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run(() => api.put('/sla-policies/order', { ids }), 'Ordre enregistré');
  };
  const saveTable = async rows => {
    const gone = rows.filter(([k, v]) => byRow[k] && !v.ttoMinutes && !v.ttrMinutes).map(([k]) => byRow[k]);
    if (gone.length && !await ask(`Supprimer l'objectif « ${gone.map(p => p.name).join(', ')} » ?`)) return;
    await run(async () => {
      let r = { data: { policies: list } };
      for (const [k, v] of rows) {
        const p = byRow[k], empty = !v.ttoMinutes && !v.ttrMinutes;
        if (p) r = empty ? await api.delete(`/sla-policies/${p.id}`) : await api.put(`/sla-policies/${p.id}`, bodyOf({ ...p, ...v }));
        else if (!empty) r = await api.post('/sla-policies', bodyOf({ ...v, active: true, name: translateText(NAMES[k]), conditions: { ...EMPTY_C, priorities: k === ALL ? [] : [k] } }));
      }
      return r;
    }, 'Tableau enregistré');
  };
  const limited = more.teams.filter(t => t.olaMinutes), free = more.teams.filter(t => !t.olaMinutes);
  const Arrow = ({ p, d, label, icon: Icon, off }) => <button type="button" disabled={busy || off} onClick={() => move(p, d)} aria-label={label} className="relative z-1 tap p-1.5 text-ink-3 hover:text-ink-1 disabled:opacity-30"><Icon size={13} /></button>;
  return (
    <div className="space-y-6">
      <PriorityTable key={`t-${key}-${filled ? model : ''}`} byRow={byRow} busy={busy} onSave={saveTable} filled={filled} />
      <section className="space-y-3" aria-labelledby="criteres">
        <Title id="criteres" title="Objectifs à critères" text="Pour un type, un canal, un sujet ou une organisation. Le plus précis l'emporte sur le tableau, puis le premier de la liste.">
          <Link to="/reglages/modeles-sla" className={SECONDARY}>Partir d'un modèle</Link><Link to={`${PAGE}/nouveau`} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvel objectif SLA</Link>
        </Title>
        {others.length ? (
          <ul className={LISTBOX}>
            {others.map((p, i) => (
              <Line key={p.id} to={`${PAGE}/${p.id}`} name={p.name} aside={others.length > 1 && <span className="flex"><Arrow p={p} d={-1} label="Monter" icon={ArrowUp} off={i === 0} /><Arrow p={p} d={1} label="Descendre" icon={ArrowDown} off={i === others.length - 1} /></span>}>
                {!p.active && <span>(inactif)</span>}<Criteria conditions={p.conditions} orgs={more.orgs} /><Delays p={p} /><span>{p.businessHours ? 'En heures ouvrées' : 'En continu'}</span><Bell n={(p.escalations || []).length} />
              </Line>
            ))}
          </ul>
        ) : <p className="rounded-2xl border border-dashed border-overlay/12 px-6 py-6 text-center text-xs text-ink-3">Aucun : tous les tickets suivent le tableau.</p>}
      </section>
      <section className="space-y-3" aria-labelledby="delais-internes">
        <Title id="delais-internes" title="Délais internes des équipes" text="Le temps dont une équipe dispose une fois que le ticket lui arrive. Il s'ajoute à l'objectif, et le demandeur ne le voit pas.">
          {free.length > 0 && <label><span className="sr-only">Donner un délai interne à une équipe</span><select ref={choose} value="" onChange={e => e.target.value && navigate(`${PAGE}/equipe-${e.target.value}`)} className={`${FIELD} py-2`}><option value="">Donner un délai à une équipe</option>{free.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}</select></label>}
        </Title>
        {limited.length ? <ul className={LISTBOX}>{limited.map(t => <Line key={t.id} to={`${PAGE}/equipe-${t.id}`} name={t.name}><span><span>Délai interne</span>{' '}<strong className="text-ink-1 font-semibold">{short(t.olaMinutes)}</strong></span><Bell n={(t.escalations || []).length} /></Line>)}</ul>
          : <p className="rounded-2xl border border-dashed border-overlay/12 px-6 py-6 text-center text-xs text-ink-3">{more.teams.length || !more.ready ? 'Aucune équipe n\'a de délai interne.' : <><span>Il n'y a pas encore d'équipe.</span>{' '}<Link to="/reglages/equipe?tab=equipes" className="text-primary-light underline">Créer une équipe</Link></>}</p>}
      </section>
      <section className="space-y-3" aria-labelledby="autres-delais">
        <Title id="autres-delais" title="Autres délais" text="Le temps permis dans un statut. Il se règle avec le statut, ou avec le sujet, qui l'emporte." />
        <div className="grid gap-3 md:grid-cols-2">
          {[['Par statut', more.statuses.map(s => [s.key, <span key="s" translate={s.builtin ? undefined : 'no'}>{s.label}</span>, s.hours, `/reglages/workflow?statut=${encodeURIComponent(s.key)}`]), '/reglages/workflow', 'Régler les statuts'],
            ['Par sujet', more.subjects.map(s => [s.subject, <span key="s" translate="no">{s.subject}</span>, s.hours, null]), '/reglages/sujets', 'Régler les sujets']].map(([title, rows, to, label]) => (
            <div key={title} className={`${CARD} space-y-2 text-xs`}>
              <h3 className="font-semibold text-ink-1">{title}</h3>
              {rows.length ? <ul className="space-y-1">{rows.map(([id, name, hours, href]) => <li key={id} className="flex justify-between gap-3"><span className="min-w-0 text-ink-2 wrap-anywhere">{href ? <Link to={href} className="hover:text-primary-light hover:underline">{name}</Link> : name}</span><span className="shrink-0 text-ink-1 tabular-nums">{`${hours} h`}</span></li>)}</ul> : <p className="text-ink-3">Aucun</p>}
              <Link to={to} className="inline-block py-1 text-primary-light hover:underline">{label}</Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
