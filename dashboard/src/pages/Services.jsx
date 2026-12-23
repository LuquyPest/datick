import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Ban, CircleCheckBig, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { INPUT } from '../components/ObjectPicker';
import { SpaceHistory } from '../components/services/History';
import { Pill } from '../components/StageTrack';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { TONES } from '../utils/changeLabels';
import { fmtDate, fmtDay, fmtSpan, fmtTime } from '../utils/format';
import { KINDS, pathOf } from '../utils/serviceKinds';
import { TEMPLATES } from '../utils/serviceTemplates';
import { ask } from '../utils/ask';

// Services → Vue d'ensemble (v19.5, utils/serviceOverview.js): incidents, problems, changes, board and
// releases together — what is going on, what waits for someone, the next seven days. Each line opens the
// page where it is done; the templates and the common history are beside.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card';
const when = d => fmtDate(d, { dateStyle: 'medium', timeStyle: 'short' });
const ago = d => fmtSpan(Date.now() - new Date(d));
const WHY = { broken: 'Un de ses changements a été refusé, annulé ou a échoué.', points: 'Des points restent à vérifier avant le déploiement.', empty: 'Elle n\'a encore aucun changement.', blackout: 'Un changement tombe dans une période bloquée.', unapproved: 'Des changements ne sont pas encore validés.' };
// code → [what waits, why, the action]
const WORDS = {
  incident_silent: x => ['Incident sans nouvelle', `Rien n'a été publié depuis ${ago(x.since)}.`, 'Donner des nouvelles'],
  incident_lead: x => ['Incident sans pilote', `Ouvert depuis ${ago(x.since)}, personne ne le mène.`, 'Choisir un pilote'],
  incident_review: x => ['Revue à écrire', `Incident résolu depuis ${ago(x.since)}.`, 'Écrire la revue'],
  incident_action: x => ['Action en retard après un incident', <span key="t" translate="no">{x.text}</span>, 'Ouvrir la revue'],
  problem_cause: x => ['Problème sans cause', `Ouvert depuis ${ago(x.since)}.`, 'Chercher la cause'],
  problem_resolve: () => ['Problème corrigé, à résoudre', 'Le changement qui le corrige est terminé.', 'Résoudre'],
  change_approve: x => (x.mine ? ['Ta validation est attendue', x.at ? `Prévu le ${when(x.at)}.` : 'Sans créneau choisi.', 'Valider ou refuser'] : ['Changement à valider', x.at ? `Prévu le ${when(x.at)}.` : 'Sans créneau choisi.', 'Voir']),
  change_revise: x => (x.status === 'refused' ? ['Changement refusé', 'À corriger, ou à annuler.', 'Voir le motif'] : ['Changement en échec', 'À reprendre, ou à annuler.', 'Reprendre']),
  change_window: x => ['Créneau passé sans démarrage', `Il finissait le ${when(x.since)}.`, 'Changer le créneau'],
  change_late: x => ['Changement qui dépasse son créneau', `Il devait finir il y a ${ago(x.since)}.`, 'Terminer'],
  change_cross: x => ['Créneaux qui se chevauchent', <React.Fragment key="t"><span>En même temps que</span> <Link to={`/changements/${x.other.id}`} className="text-primary-light underline" translate="no">{x.other.title}</Link></React.Fragment>, 'Changer un créneau'],
  meeting_vote: x => ['Ton avis est attendu', `${x.count} changement(s) à l'ordre du jour.`, 'Donner mon avis'],
  meeting_decide: x => ['Décisions à prendre', `${x.count} changement(s) sans décision depuis la réunion.`, 'Décider'],
  release_blocked: x => ['Mise en production bloquée', WHY[x.why.code], 'Voir ce qui bloque'],
  release_late: x => ['Mise en production en retard', `Elle devait finir il y a ${ago(x.since)}.`, 'Continuer'],
};
const TAB = { incident_review: '?onglet=revue', incident_action: '?onglet=revue', change_revise: '?onglet=validations' };
const SEGMENT = on => `px-2.5 py-1.5 rounded-md text-xs ${on ? 'bg-primary/15 text-ink-1 font-medium' : 'text-ink-3 hover:text-ink-1'}`;

function Now({ list, on }) {
  return (
    <section aria-labelledby="services-maintenant" className="space-y-2">
      <h2 id="services-maintenant" className="text-sm font-semibold text-ink-1">En ce moment</h2>
      {!list.length ? <p className={`${CARD} px-4 py-3 flex items-center gap-2 text-sm text-ink-2`}><CircleCheckBig size={16} aria-hidden="true" className="text-emerald-400" />{on.incidents ? 'Aucun incident, aucun changement en cours.' : 'Aucun changement en cours.'}</p> : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map(x => {
            if (x.type === 'blackout') return <li key={`b${x.id}`} className={`${CARD} p-4 space-y-1`}><p className="flex items-center gap-1.5 text-xs text-ink-3"><Ban size={13} aria-hidden="true" />Période bloquée</p><Link to="/changements?vue=calendrier" className="block text-sm font-semibold text-ink-1 hover:text-primary-light wrap-anywhere" translate="no">{x.title}</Link><p className="text-xs text-ink-3">{`Jusqu'au ${when(x.until)}`}</p></li>;
            const K = KINDS[x.type];
            return (
              <li key={`${x.type}${x.id}`} className={`${CARD} p-4 space-y-1.5 ${x.type === 'incident' ? 'border-amber-500/30!' : ''}`}>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3"><K.icon size={13} aria-hidden="true" /><span className="mr-auto">{K.label}</span><Pill tone={TONES[x.status] || TONES.draft}>{K.status[x.status]}</Pill></p>
                <Link to={pathOf(x)} className="block text-sm font-semibold text-ink-1 hover:text-primary-light wrap-anywhere" translate="no">{x.title}</Link>
                {x.type === 'incident' ? <>
                  <p className="text-xs text-ink-3">{`Depuis ${ago(x.since)} · ${x.people} membre(s) touché(s), ${x.tickets} ticket(s) ouverts`}</p>
                  <p className="text-xs text-ink-3"><span>Pilote</span> : {x.lead ? <span className="text-ink-1" translate="no">{x.lead}</span> : <span className="text-amber-300">Non attribué</span>}</p>
                </> : <p className="text-xs text-ink-3">{x.until ? `Fin prévue le ${when(x.until)}` : 'Sans fin prévue'}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Attention({ list }) {
  const [params, setParams] = useSearchParams();
  const asked = params.get('filtre') || '';
  const kinds = Object.keys(KINDS).filter(k => list.some(x => x.type === k)), mine = list.filter(x => x.mine).length;
  const on = asked === 'moi' || kinds.includes(asked) ? asked : '';
  const shown = list.filter(x => (on === 'moi' ? x.mine : !on || x.type === on));
  const pick = v => setParams(p => { const n = new URLSearchParams(p); if (v) n.set('filtre', v); else n.delete('filtre'); return n; }, { replace: true });
  return (
    <section aria-labelledby="services-attente" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="services-attente" className="text-sm font-semibold text-ink-1 mr-auto">Ce qui attend une action</h2>
        {list.length > 0 && (
          <div role="group" aria-label="Ce qui est affiché" className="flex flex-wrap rounded-lg border border-overlay/8 p-0.5">
            {[['', 'Tout', list.length], ['moi', 'Pour moi', mine], ...kinds.map(k => [k, KINDS[k].plural, list.filter(x => x.type === k).length])].map(([v, l, n]) => <button key={v} type="button" aria-pressed={on === v} onClick={() => pick(v)} className={SEGMENT(on === v)}><span>{l}</span> <span className="tabular-nums text-ink-3">{n}</span></button>)}
          </div>
        )}
      </div>
      {!shown.length ? <p className={`${CARD} px-4 py-3 flex items-center gap-2 text-sm text-ink-2`}><CircleCheckBig size={16} aria-hidden="true" className="text-emerald-400" />{on === 'moi' && list.length ? 'Rien ne t\'attend.' : 'Rien n\'attend.'}</p> : (
        <ul className={`${CARD} divide-y divide-overlay/6`}>
          {shown.map(x => {
            const K = KINDS[x.type], [title, text, label] = WORDS[x.code](x), to = `${pathOf(x)}${TAB[x.code] || ''}`;
            return (
              <li key={x.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <K.icon size={16} aria-hidden="true" className={x.urgent ? 'text-amber-400' : 'text-ink-3'} />
                <div className="min-w-48 flex-1 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"><span className={`font-semibold ${x.urgent ? 'text-amber-300' : 'text-ink-2'}`}>{title}</span>{x.urgent && <span className="sr-only"> (urgent)</span>}{x.mine && <Pill tone={TONES.in_progress}>Pour moi</Pill>}</p>
                  <Link to={to} className="block text-sm font-medium text-ink-1 hover:text-primary-light wrap-anywhere" translate="no">{x.title}</Link>
                  <p className="text-xs text-ink-3">{text}{!x.mine && x.people?.length > 0 && <> · <span translate="no">{x.people.join(', ')}</span></>}</p>
                </div>
                <Link to={to} aria-label={`${label} : ${x.title}`} className={SECONDARY}>{label}</Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Next({ list }) {
  const days = [];
  for (const x of list) { const day = new Date(x.at).toDateString(); if (days.at(-1)?.day !== day) days.push({ day, at: x.at, list: [] }); days.at(-1).list.push(x); }
  return (
    <section aria-labelledby="services-suite" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2"><h2 id="services-suite" className="text-sm font-semibold text-ink-1 mr-auto">Les 7 prochains jours</h2><Link to="/changements?vue=calendrier" className="py-1 text-xs text-primary-light hover:underline">Ouvrir le calendrier</Link></div>
      {!days.length ? <p className={`${CARD} px-4 py-3 text-sm text-ink-3`}>Rien de prévu.</p> : (
        <ol className={`${CARD} divide-y divide-overlay/6`}>
          {days.map(d => (
            <li key={d.day} className="grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
              <h3 className="text-xs font-semibold text-ink-2 first-letter:uppercase"><time>{fmtDay(d.at, { weekday: 'long', day: 'numeric', month: 'long' })}</time></h3>
              <ul className="space-y-1.5">{d.list.map(x => {
                const K = KINDS[x.type];
                return <li key={`${x.type}${x.id}`} className="flex flex-wrap items-baseline gap-x-2 text-sm"><time className="w-12 shrink-0 text-xs tabular-nums text-ink-3">{fmtTime(x.at)}</time><Link to={K ? pathOf(x) : '/changements?vue=calendrier'} className="text-ink-1 hover:text-primary-light wrap-anywhere" translate="no">{x.title}</Link><span className="text-xs text-ink-3">{K ? K.label : 'Période bloquée'}</span>{x.until && <span className="text-xs text-ink-3">{`jusqu'à ${new Date(x.until).toDateString() === d.day ? fmtTime(x.until) : when(x.until)}`}</span>}</li>;
              })}</ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Delays({ value, on, onSaved }) {
  const [f, setF] = useState(value);
  const save = async e => { e.preventDefault(); try { onSaved((await api.put('/services/settings', { silence: Number(f.silence), causeDays: Number(f.causeDays) })).data); toast.success('Enregistré'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const same = Number(f.silence) === value.silence && Number(f.causeDays) === value.causeDays;
  return (
    <details className={`${CARD} px-4 py-3 text-xs max-w-2xl`}>
      <summary className="cursor-pointer text-ink-2 hover:text-ink-1">Régler les délais d'alerte</summary>
      <form onSubmit={save} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-ink-2">Incident sans nouvelle après (minutes)<input type="number" min={10} max={1440} required value={f.silence} onChange={e => setF(x => ({ ...x, silence: e.target.value }))} className={`${INPUT} mt-1`} /></label>
        {on.problems && <label className="text-ink-2">Problème sans cause après (jours)<input type="number" min={1} max={90} required value={f.causeDays} onChange={e => setF(x => ({ ...x, causeDays: e.target.value }))} className={`${INPUT} mt-1`} /></label>}
        <button type="submit" disabled={same} className={PRIMARY}>Enregistrer</button>
      </form>
    </details>
  );
}

function Overview() {
  const [d, setD] = useState(null);
  const load = useCallback(() => api.get('/services/overview').then(r => setD(Array.isArray(r.data?.attention) ? r.data : false)).catch(() => setD(x => x || false)), []);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, 60000);
  if (d === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!d) return <p className="flex flex-wrap items-center gap-3 text-sm text-ink-3"><span>La vue d'ensemble ne répond pas.</span><button type="button" onClick={load} className={SECONDARY}><RefreshCw size={12} aria-hidden="true" />Réessayer</button></p>;
  return (
    <div className="space-y-6">
      <Now list={d.now} on={d.on} />
      <Attention list={d.attention} />
      {d.on.changes && <Next list={d.next} />}
      {(!d.on.problems || !d.on.changes) && <p className="text-xs text-ink-3">{!d.on.problems && !d.on.changes ? 'Les problèmes et les changements sont désactivés dans cet espace.' : !d.on.problems ? 'Les problèmes sont désactivés dans cet espace.' : 'Les changements sont désactivés dans cet espace.'}</p>}
      {d.canManage && <Delays key={JSON.stringify(d.settings)} value={d.settings} on={d.on} onSaved={() => load()} />}
    </div>
  );
}

// Every start in one place: a click opens the form of a new record, already written
function Models({ can }) {
  const [own, setOwn] = useState([]);
  useEffect(() => { api.get('/services/templates').then(r => setOwn(r.data?.templates || [])).catch(() => {}); }, []);
  const remove = async x => { if (!await ask(`Supprimer le modèle « ${x.name} » ?`)) return; try { await api.delete(`/services/templates/${x.id}`); setOwn(l => l.filter(y => y.id !== x.id)); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const kinds = Object.keys(TEMPLATES).filter(k => (k === 'incident' ? can('manage_settings') : can('reply_ticket')));
  if (!kinds.length) return <p className="text-sm text-ink-3">Il faut pouvoir créer des fiches pour partir d'un modèle.</p>;
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-ink-3">Choisis un point de départ : le formulaire s'ouvre déjà écrit, et rien n'est créé avant que tu valides. Une fiche bien faite peut aussi devenir un modèle, avec « En faire un modèle ».</p>
      {kinds.map(k => {
        const K = KINDS[k], to = id => `${K.path}?nouveau=1&modele=${id}`;
        const card = (id, title, text, mine) => (
          <li key={id} className="relative">
            <Link to={to(id)} className={`${CARD} h-full flex gap-3.5 p-4 hover:border-overlay/20 ${mine ? 'pr-12' : ''}`}><K.icon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-primary-light" /><span><span className="block text-sm font-semibold text-ink-1 wrap-anywhere" translate={mine ? 'no' : undefined}>{title}</span>{' '}<span className="block mt-1 text-xs text-ink-3">{text}</span></span></Link>
            {mine && can('manage_settings') && <button type="button" onClick={() => remove(mine)} aria-label={`Supprimer le modèle « ${title} »`} title="Supprimer" className="tap absolute right-3 top-3 text-ink-4 hover:text-red-400"><Trash2 size={14} /></button>}
          </li>
        );
        return (
          <section key={k} aria-labelledby={`modeles-${k}`} className="space-y-3">
            <h2 id={`modeles-${k}`} className="text-sm font-semibold text-ink-1">{K.plural}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{TEMPLATES[k].map(x => card(x.id, x.title, x.text))}{own.filter(x => x.kind === k).map(x => card(`e${x.id}`, x.name, 'Modèle de l\'espace', x))}</ul>
          </section>
        );
      })}
    </div>
  );
}

function Everything() {
  const [params, setParams] = useSearchParams();
  const type = KINDS[params.get('type')] ? params.get('type') : '';
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Fiches affichées" className="inline-flex flex-wrap rounded-lg border border-overlay/8 p-0.5">
        {[['', 'Tout'], ...Object.entries(KINDS).map(([k, x]) => [k, x.plural])].map(([v, l]) => <button key={v} type="button" aria-pressed={type === v} onClick={() => setParams(v ? { vue: 'historique', type: v } : { vue: 'historique' }, { replace: true })} className={SEGMENT(type === v)}>{l}</button>)}
      </div>
      <SpaceHistory key={type} type={type} />
    </div>
  );
}

const VIEWS = [['', 'Vue d\'ensemble', Overview], ['modeles', 'Modèles', Models], ['historique', 'Historique', Everything]];
export default function Services() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const can = p => user?.role === 'fondateur' || !!user?.permissions?.includes(p);
  const [id, , View] = VIEWS.find(v => v[0] === params.get('vue')) || VIEWS[0];
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="space-y-1"><h1 className="text-xl font-bold text-ink-1">Services</h1><p className="text-sm text-ink-3">Incidents, problèmes, changements et mises en production, au même endroit.</p></div>
      <nav aria-label="Vues des services" className="flex flex-wrap gap-1 border-b border-overlay/8">
        {VIEWS.map(([v, l]) => <Link key={v} to={v ? `/services?vue=${v}` : '/services'} aria-current={v === id ? 'page' : undefined} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${v === id ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{l}</Link>)}
      </nav>
      <View can={can} />
    </div>
  );
}
