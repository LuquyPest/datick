import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarOff, CircleCheckBig, Clock, KeyRound, MailWarning, Mail, RefreshCw, Shield, ShieldAlert, UserCheck, UserPlus, UsersRound, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import Folds from '../../components/Fold';
import { ROLE_LABELS } from '../../components/InviteDialog';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { ask } from '../../utils/ask';
import { fmtDate, fmtDay } from '../../utils/format';

// Réglages → Équipe → Vue d'ensemble (v20.2, utils/teamCare.js): what waits for someone, one subject
// open at a time, each done from here or one click away
const ROW = 'flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm', LIST = 'divide-y divide-overlay/6';
const Person = ({ p, children }) => <span className="flex-1 min-w-48"><Link to={`/reglages/equipe/${p.userId || p.id}`} translate="no" className="font-medium text-ink-1 hover:text-primary-light hover:underline">{p.name}</Link>{children && <span className="block text-xs text-ink-3">{children}</span>}</span>;
const Go = ({ to, children }) => <Link to={to} className={SECONDARY}>{children}</Link>;
const HOLDS = open => (open > 0 ? `${open} ticket(s) ouvert(s) à son nom` : 'Aucun ticket ouvert à son nom');

function Invitations({ list, expired, reload, canFounder }) {
  const [busy, setBusy] = useState(null);
  const run = async (i, fn, said) => { setBusy(i.id); try { await fn(); toast.success(said); await reload(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(null); };
  return (
    <ul className={LIST}>{list.map(i => (
      <li key={i.id} className={ROW}>
        <span className="flex-1 min-w-48"><span translate="no" className="font-medium text-ink-1 wrap-anywhere">{i.email}</span>
          <span className="block text-xs text-ink-3"><span>{ROLE_LABELS[i.role]}</span>{i.grade && <> · <span translate="no">{i.grade}</span></>} · <span className={i.soon && !expired ? 'text-amber-400' : ''}>{expired ? `expirée le ${fmtDay(i.until)}` : `valable jusqu'au ${fmtDate(i.until)}`}</span></span></span>
        {(canFounder || i.role !== 'fondateur') && <button type="button" disabled={busy === i.id} onClick={() => run(i, () => api.post(`/invitations/${i.id}/resend`), 'Invitation renvoyée, avec un nouveau lien')} className={SECONDARY}><RefreshCw size={13} aria-hidden="true" />Renvoyer</button>}
        {!expired && <button type="button" disabled={busy === i.id} onClick={() => run(i, () => api.delete(`/invitations/${i.id}`), 'Invitation révoquée')} className={`${SECONDARY} hover:text-red-400`}><X size={13} aria-hidden="true" />Révoquer</button>}
      </li>))}</ul>
  );
}

export default function TeamOverview({ d, founder, reload, onInvite }) {
  const [busy, setBusy] = useState(false);
  const accept = async p => {
    if (!await ask(`Accepter ${p.name} dans l'équipe ? Sans grade, cette personne entre sans aucun droit : tu pourras lui en donner un sur sa fiche.`)) return;
    setBusy(true);
    try { await api.patch(`/users/${p.id}/role`, { role: 'support' }); toast.success('Personne acceptée'); await reload(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const people = (list, line, action) => <ul className={LIST}>{list.map(p => <li key={p.id} className={ROW}><Person p={p}>{line(p)}</Person>{action(p)}</li>)}</ul>;
  const blocked = (d.unsafe || []).filter(p => p.blocked).length;
  const subjects = [
    { id: 'attente', icon: UserCheck, title: 'Personnes qui attendent d\'entrer', summary: 'Elles se sont connectées, mais ne voient encore rien.', list: d.waiting,
      content: people(d.waiting, p => <><span>{`depuis le ${fmtDay(p.since)}`}</span>{p.discord && <> · <span>A le rôle support sur Discord</span></>}</>, p => <>{founder && <button type="button" disabled={busy} onClick={() => accept(p)} className={PRIMARY}>Accepter</button>}<Go to={`/reglages/equipe/${p.id}`}>Donner un grade</Go></>) },
    { id: 'sansgrade', icon: KeyRound, title: 'Dans l\'équipe, mais sans aucun droit', summary: 'Sans grade, une personne entre et ne voit rien.', list: d.noGrade, content: people(d.noGrade, () => 'Support', p => <Go to={`/reglages/equipe/${p.id}`}>Donner un grade</Go>) },
    { id: 'expirees', icon: MailWarning, title: 'Invitations restées sans réponse', summary: 'Leur lien ne marche plus.', list: d.invitations.expired, content: <Invitations list={d.invitations.expired} expired reload={reload} canFounder={founder} /> },
    { id: 'invitations', icon: Mail, title: 'Invitations en attente', summary: 'Le lien est parti, la personne ne l\'a pas encore ouvert.', list: d.invitations.pending, content: <Invitations list={d.invitations.pending} reload={reload} canFounder={founder} /> },
    ...(founder ? [
      { id: '2fa', icon: ShieldAlert, title: 'Comptes sans double authentification', list: d.unsafe,
        summary: d.policy === 'none' ? 'Elle n\'est exigée de personne.' : blocked ? `${blocked} personne(s) ne peuvent plus travailler tant qu'elle n'est pas activée.` : 'Elle n\'est exigée que des fondateurs.',
        content: <>{people(d.unsafe, p => <><span>{ROLE_LABELS[p.role]}</span>{p.blocked && <> · <span className="text-amber-400">bloqué jusqu'à ce qu'elle soit activée</span></>}</>, () => null)}<p className="flex flex-wrap items-center gap-3 pt-3 border-t border-overlay/6 text-xs text-ink-3"><span className="flex-1 min-w-48">Chaque personne l'active depuis son propre profil ; toi, tu choisis de qui elle est exigée.</span><Go to="/reglages/acces">Régler l'exigence</Go></p></> },
      { id: 'groupes', icon: Shield, title: 'Accès par tag incomplets', summary: 'Un groupe sans personne cache ses tickets à toute l\'équipe ; un groupe sans tag ne sert à rien.', list: d.groups,
        content: <ul className={LIST}>{d.groups.map(g => <li key={g.id} className={ROW}><span className="flex-1 min-w-48"><span translate="no" className="font-medium text-ink-1">{g.name}</span><span className="block text-xs text-ink-3">{g.problem === 'people' ? 'Personne dedans : seuls les fondateurs voient ces tickets' : 'Aucun tag : ce groupe ne limite rien'}</span></span><Go to={`/reglages/roles/${g.id}`}>Compléter</Go></li>)}</ul> },
      { id: 'equipes', icon: UsersRound, title: 'Équipes sans personne', summary: 'Les tickets y arrivent et personne ne les prend.', list: d.emptyTeams, content: <ul className={LIST}>{d.emptyTeams.map(t => <li key={t.id} className={ROW}><span translate="no" className="flex-1 min-w-48 font-medium text-ink-1">{t.name}</span><Go to="/reglages/equipe?tab=equipes">Composer l'équipe</Go></li>)}</ul> },
    ] : []),
    { id: 'sansequipe', icon: UsersRound, title: 'Personnes sans équipe', summary: 'Elles ne reçoivent aucun ticket par une file d\'équipe.', list: d.noTeam, content: people(d.noTeam, p => ROLE_LABELS[p.role], () => founder && <Go to="/reglages/equipe?tab=equipes">Composer les équipes</Go>) },
    { id: 'inactifs', icon: Clock, title: 'Pas venues depuis 90 jours', summary: 'Un compte qui ne sert plus garde ses droits.', list: d.idle, content: people(d.idle, p => <><span>{`dernière connexion le ${fmtDay(p.last)}`}</span> · <span>{HOLDS(p.open)}</span></>, p => <Go to={`/reglages/equipe/${p.id}`}>Revoir ses droits</Go>) },
  ].filter(s => s.list?.length).map(s => ({ ...s, count: s.list.length }));
  const c = d.counts;
  const figures = [['Personnes', c.people, '/reglages/equipe'], ['Fondateurs', c.founders, '/reglages/equipe?role=fondateur'], ['En vacances', c.away, '/reglages/equipe?presence=vacances'], ['Équipes', c.teams, founder ? '/reglages/equipe?tab=equipes' : null]];
  const box = 'block h-full rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3';
  return (
    <div className="space-y-6 max-w-6xl">
      <ul className="grid grid-cols-2 lg:grid-cols-4 gap-3">{figures.map(([label, n, to]) => {
        const inside = <><span className="block text-2xl font-bold text-ink-1 tabular-nums">{n}</span><span className="block text-xs text-ink-3">{label}</span></>;
        return <li key={label}>{to ? <Link to={to} className={`${box} hover:border-primary/40`}>{inside}</Link> : <div className={box}>{inside}</div>}</li>;
      })}</ul>
      <section aria-labelledby="equipe-regarder" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="equipe-regarder" className="text-sm font-semibold text-ink-1">À regarder</h2><button type="button" onClick={onInvite} className={PRIMARY}><UserPlus size={13} aria-hidden="true" />Inviter</button></div>
        {!subjects.length ? <p className="flex items-center gap-2 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-6 text-sm text-ink-2"><CircleCheckBig size={17} className="text-emerald-400" aria-hidden="true" />Rien n'attend : chaque personne a ses droits, aucune invitation ne traîne.</p>
          : <Folds items={subjects} first={subjects[0].id} heading="h3" />}
      </section>
      <section aria-labelledby="equipe-absences" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="equipe-absences" className="text-sm font-semibold text-ink-1">Absences des 14 prochains jours</h2><Go to="/reglages/equipe?tab=absences"><CalendarOff size={13} aria-hidden="true" />Planifier une absence</Go></div>
        {!d.absences.length ? <p className="rounded-2xl border border-overlay/6 bg-surface-card px-4 py-4 text-sm text-ink-3">Aucune absence prévue.</p> : (
          <ul className={`${LIST} rounded-2xl border border-overlay/6 bg-surface-card px-4`}>{d.absences.map(a => (
            <li key={a.id} className={ROW}><Person p={a}><span>{`${fmtDay(a.from)} → ${fmtDay(a.to)}`}</span>{a.reason && <> · <span translate="no">{a.reason}</span></>}</Person>
              <span className={`text-xs ${a.open ? 'text-amber-400' : 'text-ink-3'}`}>{HOLDS(a.open)}</span><span className={`text-xs font-semibold ${a.active ? 'text-sky-400' : 'text-ink-3'}`}>{a.active ? 'En cours' : 'Prévue'}</span></li>))}</ul>)}
      </section>
      {founder && d.guests?.length > 0 && (
        <section aria-labelledby="equipe-invites" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="equipe-invites" className="text-sm font-semibold text-ink-1">Accès invités ouverts</h2><Go to="/reglages/invites">Gérer les accès</Go></div>
          <ul className={`${LIST} rounded-2xl border border-overlay/6 bg-surface-card px-4`}>{d.guests.map(g => <li key={g.id} className={ROW}><span translate="no" className="flex-1 min-w-48 font-medium text-ink-1">{g.label}</span><span className="text-xs text-ink-3">{`jusqu'au ${fmtDate(g.until)}`}</span><span className="text-xs text-ink-3">{g.uses ? `${g.uses} ouverture(s)` : 'Jamais ouvert'}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}
