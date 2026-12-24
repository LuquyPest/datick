import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, CircleX, FlaskConical, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { CHOICES } from '../rules/shared';
import ObjectPicker, { searchTickets } from '../ObjectPicker';
import { PRIMARY } from '../RecordPage';
import { CARD, CRITERIA, FIELD, OBJECTIVE, StateOf, Values, short } from './shared';

// v19.0 (POST /api/sla/test, utils/slaExplain.js): which objective a ticket takes, when its delays end, and
// why. A real ticket, or one that is imagined. Nothing is changed.
//   policy: an objective as written, saved or not · team: the internal limit of a team as written
const WHY = {
  chosen: 'Choisi', inactive: 'Inactif', unmet: 'Critères non remplis', less_precise: 'Rempli, mais moins précis', later: 'Rempli, mais placé après', other: 'Pas regardé',
};
const HOURS = { contract: 'du contrat', organization: 'de l\'organisation', team: 'de l\'équipe', space: 'de l\'espace' };
const VIA = { rule: 'Imposé par une règle automatique : ses critères ne comptent pas.', contract: 'Donné par le contrat de l\'organisation : il passe avant les critères.', criteria: 'Ses critères sont remplis, et aucun autre n\'est plus précis.' };
const LEVEL = l => [l.notify && 'Prévenir', l.raisePriority && 'Monter la priorité', l.alertChannel && 'Salon d\'escalade', l.teamId && 'Passer à une autre équipe', l.followerIds?.length > 0 && 'Ajouter des observateurs'].filter(Boolean);

function Delay({ d, title }) {
  return (
    <li className="py-2.5 space-y-1.5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><strong className="font-semibold text-ink-1">{title || OBJECTIVE[d.objective]}</strong><span className="text-ink-3">{short(d.minutes)}</span>{d.state && <StateOf state={d.state} />}</p>
      {d.dueAt ? <p className="text-ink-2"><span>Échéance :</span>{' '}<time className="font-medium text-ink-1">{fmtDate(d.dueAt, { dateStyle: 'full', timeStyle: 'short' })}</time></p>
        : <p className="text-ink-3">{d.startsAt ? 'Jamais atteinte : ces horaires n\'ont aucune heure ouverte.' : 'Commence au prochain message du demandeur.'}</p>}
      {d.pausedMinutes > 0 && <p className="text-ink-3">{`Repoussée de ${short(d.pausedMinutes)}, le temps passé en attente.`}</p>}
      {d.levels.length > 0 && (
        <ul className="space-y-0.5 text-ink-3">
          {d.levels.map((l, i) => <li key={i}><span className="tabular-nums">{`${l.percent} %`}</span>{l.at && <>{' · '}<time>{fmtDate(l.at)}</time></>}{' · '}{LEVEL(l).map((t, k) => <React.Fragment key={t}>{k > 0 && ', '}<span>{t}</span></React.Fragment>)}{l.fired && <>{' · '}<span>déjà fait</span></>}</li>)}
        </ul>
      )}
    </li>
  );
}

function Answer({ r, ctx, team }) {
  const others = r.policies.filter(p => p.state !== 'chosen');
  return (
    <div role="status" className="text-xs space-y-4">
      {!team && (
        <div className="space-y-1">
          <p className="text-ink-3">Objectif</p>
          <p className="text-sm font-semibold text-ink-1">{r.policy ? <span translate="no">{r.policy.name}</span> : 'Aucun objectif : ce ticket n\'a pas d\'échéance.'}</p>
          {r.via && <p className="text-ink-2">{VIA[r.via]}</p>}
          {r.contract && <p className="text-ink-3" translate="no">{r.contract.name}</p>}
          {r.policy && <p className="text-ink-3">{r.calendar ? <><span translate="no">{r.calendar.name}</span>{' ('}<span>{HOURS[r.calendar.from]}</span>{')'}</> : r.policy.businessHours ? 'Aucun calendrier ne s\'applique : le temps compte jour et nuit.' : 'Le temps compte jour et nuit.'}</p>}
        </div>
      )}
      {team && !r.teamDelay && <p className="text-ink-2">Ce délai ne s'applique pas à ce ticket : il n'est pas dans cette équipe, ou aucun délai n'est écrit.</p>}
      {(team ? r.teamDelay : r.delays.length > 0 || r.teamDelay || r.status) && (
        <ul className="divide-y divide-overlay/6 border-y border-overlay/6">
          {!team && r.delays.map(d => <Delay key={d.objective} d={d} />)}
          {r.teamDelay && <Delay d={r.teamDelay} title={<><span>Délai interne</span>{' '}<span translate="no">{r.teamDelay.team}</span></>} />}
          {!team && r.status && <Delay d={{ objective: 'status', minutes: r.status.hours * 60, state: r.status.state, startsAt: r.ticket.openedAt, dueAt: r.status.dueAt, levels: [] }} />}
        </ul>
      )}
      {!team && others.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-ink-3">Pourquoi pas les autres</p>
          <ul className="space-y-2">
            {others.map(p => (
              <li key={p.id}>
                <span className="font-medium text-ink-1" translate="no">{p.name}</span>{' : '}<span className="text-ink-2">{WHY[p.state]}</span>
                {p.state === 'unmet' && <span className="block space-y-0.5 mt-0.5">{p.criteria.map(c => { const Icon = c.ok ? CircleCheck : CircleX; return <span key={c.field} className="flex items-start gap-1.5 text-ink-3"><Icon size={12} className={`shrink-0 mt-0.5 ${c.ok ? 'text-emerald-400' : 'text-red-400'}`} aria-hidden="true" /><span className="min-w-0"><span className="sr-only">{c.ok ? 'Rempli' : 'Non rempli'}</span>{' '}<span>{CRITERIA.find(x => x[0] === c.field)?.[1]}</span>{' : '}<Values field={c.field} values={c.values} orgs={ctx.orgs} /></span></span>; })}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function Trial({ policy = null, team = null, ready = true, ctx, wide = false }) {
  const [mode, setMode] = useState('imagined'), [ticket, setTicket] = useState(null);
  const [form, setForm] = useState({ priority: 'normal', type: 'request', channel: 'discord', subject: '', organizationId: '', teamId: '', openedAt: '' });
  const [answer, setAnswer] = useState(null), [busy, setBusy] = useState(false);
  const written = JSON.stringify([policy, team, mode, ticket?.id, form]), now = useRef(written);
  now.current = written;
  useEffect(() => setAnswer(null), [written]);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const run = async () => {
    setBusy(true);
    const body = mode === 'real' ? { ticketId: ticket.id } : { ticket: { ...form, organizationId: form.organizationId || null, teamId: team ? team.id : form.teamId || null, subject: form.subject || null, openedAt: form.openedAt ? new Date(form.openedAt).toISOString() : null } };
    // An answer about something changed meanwhile is not shown
    try { const { data } = await api.post('/sla/test', { ...body, policy: policy || undefined, team: team || undefined }); if (now.current === written) setAnswer(data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const select = (k, label, options, own) => (
    <label className="space-y-1 block min-w-0"><span className="block text-xs text-ink-3">{label}</span><select value={form[k]} onChange={e => set(k, e.target.value)} className={`${FIELD} w-full`}>{options.map(([v, l, said]) => <option key={v} value={v} translate={own && !said ? 'no' : undefined}>{l}</option>)}</select></label>
  );
  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="essai">
      <div>
        <h3 id="essai" className="text-sm font-semibold text-ink-1">{wide ? 'Le ticket' : 'Essayer sur un ticket'}</h3>
        <p className="text-xs text-ink-3 mt-0.5">{wide ? 'Les objectifs tels qu\'ils sont enregistrés. Rien n\'est modifié.' : 'Avec ce qui est écrit ici, enregistré ou non. Rien n\'est modifié.'}</p>
      </div>
      <div className={wide ? 'grid gap-6 lg:grid-cols-2 items-start' : 'space-y-3'}>
        <div className="space-y-3">
          <div role="group" aria-label="Ticket à essayer" className="flex flex-wrap gap-1.5">
            {[['imagined', 'Un ticket imaginé'], ['real', 'Un vrai ticket']].map(([v, l]) => <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)} className={`px-3 py-2 rounded-lg text-xs border ${mode === v ? 'border-primary/50 bg-primary/10 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{l}</button>)}
          </div>
          {mode === 'real' ? <div className="space-y-1"><p className="text-xs text-ink-3">Ticket</p><ObjectPicker value={ticket} onPick={setTicket} search={searchTickets} label="Ticket sur lequel essayer" placeholder="Numéro, sujet ou demandeur" /></div> : (
            <div className="grid gap-3 grid-cols-1 min-[26rem]:grid-cols-2">
              {select('priority', 'Priorité', CHOICES.priority)}
              {select('type', 'Type', CHOICES.type)}
              {select('channel', 'Canal', CHOICES.channel)}
              {select('subject', 'Sujet', [['', 'Aucun', true], ...ctx.subjects.map(s => [s, s])], true)}
              {ctx.orgs.length > 0 && select('organizationId', 'Organisation', [['', 'Aucune', true], ...ctx.orgs.map(o => [o.id, o.name])], true)}
              {!team && ctx.teams.length > 0 && select('teamId', 'Équipe', [['', 'Selon le sujet', true], ...ctx.teams.map(t => [t.id, t.name])], true)}
              <label className="space-y-1 block min-w-0"><span className="block text-xs text-ink-3">Ouvert le (vide : maintenant)</span><input type="datetime-local" value={form.openedAt} onChange={e => set('openedAt', e.target.value)} className={`${FIELD} w-full`} /></label>
            </div>
          )}
          <button type="button" onClick={run} disabled={busy || !ready || (mode === 'real' && !ticket)} className={PRIMARY}>{busy ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} aria-hidden="true" />}Essayer</button>
          {!ready && <p className="text-xs text-ink-3">Complète d'abord ce qui est marqué « À compléter ».</p>}
          {mode === 'real' && answer?.ticket.id && <p className="text-xs"><Link to={`/tickets/${answer.ticket.id}`} className="text-primary-light underline">{`Ouvrir le ticket #${answer.ticket.id}`}</Link></p>}
        </div>
        <div>{answer ? <Answer r={answer} ctx={ctx} team={team} /> : wide && <p className="rounded-xl border border-dashed border-overlay/12 px-4 py-10 text-center text-sm text-ink-3">L'objectif, ses échéances et la raison du choix s'affichent ici.</p>}</div>
      </div>
    </section>
  );
}
