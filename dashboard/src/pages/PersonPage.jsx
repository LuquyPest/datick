import React, { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, Minus, User } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link, useParams } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import Absences from '../components/Absences';
import ChartData from '../components/ChartData';
import GradeTag from '../components/GradeTag';
import RecordPage, { PRIMARY, Property, SECONDARY } from '../components/RecordPage';
import { COMPARED, FIGURES, Figure, PeriodPicker } from '../components/TeamFigures';
import { fmtDate, fmtDay } from '../utils/format';
import { DOMAINS } from '../utils/permissions';
import ObjectPicker, { searchTickets } from '../components/ObjectPicker';
import { PersonEffect } from './team/Effect';
import RightsHistory from './team/RightsHistory';
import { RoleBadge } from './Equipe';
import { ask } from '../utils/ask';

// Réglages → Équipe → one person (v16.3, utils/teamInsight.js): grades, teams, skills and absences;
// what the person really can do and see, and the grade it comes from; what they did.
// v20.2: another grade is tried first (who gains and loses what), then given; why a ticket is seen or not
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3';
const LANGS = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português' };
const ROLES = [{ value: 'nouveau', label: 'Nouveau' }, { value: 'support', label: 'Support' }, { value: 'fondateur', label: 'Fondateur' }];

function Toggle({ on, onClick, label, disabled, own }) {
  return <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} translate={own ? 'no' : undefined} className={`tap px-2 py-1 rounded-md text-xs border disabled:opacity-60 ${on ? 'bg-primary/15 border-primary/40 text-ink-1' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>;
}

const Yes = ({ on }) => (on ? <><Check size={14} className="text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" /><span className="sr-only">Oui :</span></> : <><Minus size={14} className="text-ink-4 shrink-0 mt-0.5" aria-hidden="true" /><span className="sr-only">Non :</span></>);

// v20.2: the page in a few lines, before the detail
function InShort({ p }) {
  const has = p.rights.permissions.filter(x => x.has).map(x => x.id);
  const lines = DOMAINS.map(d => ({ d, on: d.items.filter(x => has.includes(x.id)) }));
  return (
    <section className={CARD}>
      <h2 className="text-sm font-semibold text-ink-1">En bref</h2>
      <dl className="grid gap-3 sm:grid-cols-2">{lines.map(({ d, on }) => (
        <div key={d.id}><dt className="text-xs text-ink-3">{d.label}</dt>
          <dd className={`text-sm ${on.length ? 'text-ink-1' : 'text-ink-3'}`}>{!on.length ? 'Rien' : on.length === d.items.length ? 'Tout' : on.map((x, i) => <React.Fragment key={x.id}>{i > 0 && ', '}<span>{x.label}</span></React.Fragment>)}</dd></div>))}</dl>
    </section>
  );
}

// « Why does this person not see this ticket? » : each condition of the ticket, met or not
const WHY = {
  founder: () => 'Un fondateur voit tous les tickets.',
  pending: () => 'Ce compte attend encore d\'entrer dans l\'équipe.',
  permission: c => (c.ok ? 'A le droit « Voir les tickets ».' : 'Il lui manque le droit « Voir les tickets ».'),
  confidential: () => 'Ce ticket est confidentiel : fondateurs seulement.',
  grade: c => (c.ok ? 'Ce ticket est réservé à un grade que cette personne a, ou qui est sous le sien :' : 'Ce ticket est réservé à un grade que cette personne n\'a pas :'),
  group: c => (c.ok ? 'Ce ticket porte un tag réservé, et cette personne est dans le groupe :' : 'Ce ticket porte un tag réservé, et cette personne n\'est pas dans le groupe :'),
};
function TicketCheck({ p }) {
  const [r, setR] = useState(null);
  const pick = t => { if (!t) return setR(null); return api.get(`/team-care/people/${p.user_id}/tickets/${t.id}`).then(x => setR(x.data)).catch(err => toast.error(err.response?.data?.error || 'Erreur')); };
  return (
    <section className={CARD}>
      <h2 className="text-sm font-semibold text-ink-1">Voit-elle ce ticket ?</h2>
      <p className="text-xs text-ink-3">Choisis un ticket : la réponse du serveur, et pourquoi.</p>
      <div className="max-w-md"><ObjectPicker onPick={pick} search={searchTickets} label="Chercher un ticket" placeholder="Numéro ou titre d'un ticket" /></div>
      {r && (
        <div role="status" className="rounded-xl border border-overlay/8 p-3 space-y-2">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink-1">{r.sees ? <Eye size={15} className="text-emerald-400" aria-hidden="true" /> : <EyeOff size={15} className="text-red-400" aria-hidden="true" />}<span>{r.sees ? 'Oui, cette personne voit' : 'Non, cette personne ne voit pas'}</span><Link to={`/tickets/${r.ticket.id}`} translate="no" className="text-primary-light hover:underline">{`#${r.ticket.id} ${r.ticket.subject || ''}`}</Link></p>
          <ul className="space-y-1">{r.why.map(c => <li key={c.id} className="flex items-start gap-2 text-sm text-ink-2"><Yes on={c.ok} /><span><span>{WHY[c.id](c)}</span>{(c.grade || c.groups) && <> <strong translate="no">{c.grade || c.groups.join(', ')}</strong></>}</span></li>)}</ul>
          {r.why.length === 1 && r.why[0].id === 'permission' && r.sees && <p className="text-xs text-ink-3">Ce ticket n'est réservé à personne.</p>}
        </div>
      )}
    </section>
  );
}

function Rights({ p }) {
  const { reason, permissions, grades, groups } = p.rights, founder = reason === 'founder';
  return (
    <>
      <p className={`rounded-xl border px-4 py-3 text-sm text-ink-2 ${founder ? 'border-primary/25 bg-primary/6' : reason === 'pending' ? 'border-amber-500/25 bg-amber-500/8' : 'border-overlay/8'}`}>
        {founder ? 'Fondateur : tous les droits et tous les tickets, quels que soient ses grades.' : reason === 'pending' ? 'Compte en attente : cette personne n\'entre pas encore dans l\'espace, même avec un grade.' : 'Ses droits viennent de ses grades : ils s\'additionnent.'}
      </p>
      {reason === 'grades' && <InShort p={p} />}
      <TicketCheck p={p} />
      <section className={CARD}>
        <h2 className="text-sm font-semibold text-ink-1">Ce que cette personne peut faire</h2>
        {DOMAINS.map(d => (
          <div key={d.id}>
            <h3 className="text-xs font-semibold text-ink-3 mb-1">{d.label}</h3>
            <ul className="divide-y divide-overlay/5">
              {d.items.map(x => {
                const r = permissions.find(q => q.id === x.id) || { has: false, from: [] };
                return (
                  <li key={x.id} className="flex flex-wrap items-start gap-x-2 gap-y-1 py-1.5 text-sm">
                    <Yes on={r.has} /><span className={r.has ? 'text-ink-1' : 'text-ink-3'}>{x.label}</span>
                    {r.from.length > 0 && <span className="ml-auto inline-flex flex-wrap items-center gap-1 text-xs text-ink-3"><span>par</span>{r.from.map(g => <Link key={g.id} to={`/reglages/grades/${g.id}`}><GradeTag grade={g} /></Link>)}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
      <section className={CARD}>
        <h2 className="text-sm font-semibold text-ink-1">Les tickets que cette personne voit</h2>
        <p className="text-sm text-ink-2">{founder ? 'Tous, y compris les tickets confidentiels.' : permissions.find(x => x.id === 'view_tickets')?.has ? 'Tous ceux qui ne sont réservés à personne, et parmi les tickets réservés :' : 'Aucun : il lui manque le droit « Voir les tickets ».'}</p>
        {!founder && permissions.find(x => x.id === 'view_tickets')?.has && (
          <ul className="space-y-1.5">
            {grades.map(g => <li key={`g${g.id}`} className="flex items-start gap-2 text-sm"><Yes on={g.sees} /><span className={g.sees ? 'text-ink-1' : 'text-ink-3'}><span>réservés au grade</span> <strong translate="no">{g.name}</strong>{g.sees && <span className="text-xs text-ink-3">{g.own ? ' — son grade' : ' — sous un de ses grades'}</span>}</span></li>)}
            {groups.map(g => <li key={`t${g.id}`} className="flex items-start gap-2 text-sm"><Yes on={g.sees} /><span className={g.sees ? 'text-ink-1' : 'text-ink-3'}><span>portant le tag</span> <strong translate="no">{g.tags.join(', ')}</strong> <span className="text-xs text-ink-3">{`— groupe « ${g.name} »`}</span></span></li>)}
            <li className="flex items-start gap-2 text-sm"><Yes on={false} /><span className="text-ink-3">confidentiels : fondateurs seulement</span></li>
          </ul>
        )}
      </section>
    </>
  );
}

// Another set of grades, or out of the team: what it does, then « Appliquer »
function Draft({ p, wanted, grades, busy, onApply, onDrop }) {
  const [d, setD] = useState(null), body = JSON.stringify(wanted.role ? { role: wanted.role } : { grades: wanted.grades });
  useEffect(() => { let on = true; setD(null); api.post(`/team-care/people/${p.user_id}/preview`, JSON.parse(body)).then(r => on && setD(r.data)).catch(() => on && setD(false)); return () => { on = false; }; }, [body, p.user_id]);
  const had = p.grades.map(g => g.id), named = id => p.grades.find(g => g.id === id) || grades.find(g => g.id === id);
  const added = (wanted.grades || []).filter(id => !had.includes(id)).map(named).filter(Boolean), removed = wanted.grades ? p.grades.filter(g => !wanted.grades.includes(g.id)) : [];
  return (
    <section role="region" aria-label="Avant d'appliquer" className="rounded-2xl border border-primary/40 bg-primary/6 p-4 space-y-3">
      <h2 className="text-sm font-semibold text-ink-1">Avant d'appliquer</h2>
      {wanted.role && <p className="text-sm text-ink-2">Cette personne sort de l'équipe : elle garde son compte et ses grades, mais ne voit plus rien.</p>}
      {(added.length > 0 || removed.length > 0) && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-2">
        {added.length > 0 && <span className="inline-flex flex-wrap items-center gap-1.5"><span>Donner</span>{added.map(g => <GradeTag key={g.id} grade={g} />)}</span>}
        {removed.length > 0 && <span className="inline-flex flex-wrap items-center gap-1.5"><span>Retirer</span>{removed.map(g => <GradeTag key={g.id} grade={g} />)}</span>}</div>}
      {d === null ? <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" /> : d === false ? <p className="text-sm text-ink-3">L'aperçu n'est pas disponible.</p> : <div role="status">{d.role.from === 'nouveau' && d.role.to === 'support' && <p className="mb-2 text-sm text-ink-2">Cette personne entre aussi dans l'équipe.</p>}<PersonEffect d={d} /></div>}
      <div className="flex flex-wrap gap-2"><button type="button" onClick={onApply} disabled={busy} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Appliquer</button><button type="button" onClick={onDrop} disabled={busy} className={SECONDARY}>Annuler</button></div>
    </section>
  );
}

function Did({ id }) {
  const [period, setPeriod] = useState('month'), [row, setRow] = useState(null), [detail, setDetail] = useState(null);
  useEffect(() => {
    let on = true;
    setRow(null);
    api.get('/staff', { params: period === 'all' ? {} : { period } }).then(r => on && setRow((Array.isArray(r.data) ? r.data : []).find(x => x.admin_id === id) || {})).catch(() => on && setRow({}));
    return () => { on = false; };
  }, [period, id]);
  // 404 for someone who has not worked on a ticket yet
  useEffect(() => { api.get(`/staff/${id}`).then(r => setDetail(r.data)).catch(() => setDetail(false)); }, [id]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3"><PeriodPicker value={period} onChange={setPeriod} /><p className="text-xs text-ink-3">{COMPARED[period]}</p></div>
      {row === null ? <Loader2 size={16} className="animate-spin text-ink-4" /> : <dl className="grid grid-cols-2 xl:grid-cols-4 gap-3">{FIGURES.map(f => <div key={f.id} className="rounded-2xl border border-overlay/6 bg-surface-card p-4"><dt className="text-xs text-ink-3">{f.label}</dt><dd className="mt-1 text-lg font-semibold"><Figure f={f} row={row} /></dd></div>)}</dl>}
      {detail?.activity?.length > 0 && (
        <section className={CARD}>
          <h2 className="text-sm font-semibold text-ink-1">Tickets fermés, 30 derniers jours</h2>
          <div className="h-40"><ResponsiveContainer width="100%" height="100%"><BarChart data={detail.activity} margin={{ top: 4, right: 0, left: -20, bottom: 0 }}>
            <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'var(--color-ink-3)' }} tickFormatter={d => d.slice(5)} /><YAxis tick={{ fontSize: 10, fill: 'var(--color-ink-3)' }} allowDecimals={false} />
            <Tooltip itemStyle={{ color: 'var(--color-ink-1)' }} contentStyle={{ background: 'var(--color-surface-card)', border: '1px solid var(--color-ink-4)', borderRadius: 8, fontSize: 12 }} formatter={v => [v, 'tickets fermés']} /><Bar dataKey="count" fill="var(--viz-1)" radius={[3, 3, 0, 0]} />
          </BarChart></ResponsiveContainer></div>
          <ChartData label="Tickets fermés, 30 derniers jours" data={detail.activity} x={['Jour', d => d.day.slice(5)]} series={[['Tickets fermés', 'count']]} />
        </section>
      )}
      {detail?.recentTickets?.length > 0 && (
        <section className={CARD}>
          <h2 className="text-sm font-semibold text-ink-1">Derniers tickets fermés</h2>
          <ul className="divide-y divide-overlay/5">{detail.recentTickets.map(t => <li key={t.id}><Link to={`/tickets/${t.id}`} className="flex flex-wrap items-baseline gap-x-2 py-2 text-sm hover:underline"><span className="text-ink-3 tabular-nums">{`#${t.id}`}</span><span className="text-ink-1" translate="no">{t.subject || '—'}</span><span className="ml-auto text-xs text-ink-3">{t.closed_at ? fmtDay(t.closed_at) : '—'}</span></Link></li>)}</ul>
        </section>
      )}
      {detail === false && <p className="text-sm text-ink-3">Cette personne n'a encore fermé ni pris aucun ticket.</p>}
    </>
  );
}

export default function PersonPage() {
  const { userId } = useParams(), { user: me } = useAuth(), founder = me?.role === 'fondateur', self = userId === String(me?.id);
  const [p, setP] = useState(null), [failed, setFailed] = useState(''), [grades, setGrades] = useState([]), [skills, setSkills] = useState([]), [busy, setBusy] = useState(false), [wanted, setWanted] = useState(null);
  const load = useCallback(() => api.get(`/users/${userId}`).then(r => setP(r.data)).catch(err => setFailed(err.response?.data?.error || 'Erreur')), [userId]);
  useEffect(() => {
    setP(null); setFailed(''); setWanted(null); load();
    api.get('/grades').then(r => setGrades(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    api.get('/skills').then(r => setSkills(r.data?.skills || [])).catch(() => {});
  }, [load]);
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!p) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  // The rights are read again after each change: they are shown as the server applies them
  const act = async (fn, ok) => { setBusy(true); try { await fn(); toast.success(ok); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } await load(); setBusy(false); };
  const setRole = async role => {
    if (role === 'fondateur' && !await ask(`Donner le rôle « Fondateur » à ${p.username} ? Cette personne aura tous les droits, verra tous les tickets, même confidentiels, et pourra te retirer les tiens.`)) return;
    if (p.role === 'fondateur' && !await ask(p.grades.length ? `Retirer le rôle « Fondateur » à ${p.username} ? Il ne lui restera que les droits de ses grades.` : `Retirer le rôle « Fondateur » à ${p.username} ? Sans grade, il ne lui restera aucun droit.`)) return;
    if (role === 'nouveau' && p.role === 'support') { setWanted({ role }); return; }
    act(() => api.patch(`/users/${p.user_id}/role`, { role }), 'Rôle mis à jour');
  };
  // Grades: what is wanted is shown with what it does; the ones to give go first, so that nobody is
  // left without rights in between
  const had = p.grades.map(g => g.id), now = wanted?.grades || had;
  const want = list => setWanted(list.length === had.length && list.every(id => had.includes(id)) ? null : { grades: list });
  const apply = () => act(async () => {
    if (wanted.role) await api.patch(`/users/${p.user_id}/role`, { role: wanted.role });
    else {
      for (const id of wanted.grades.filter(x => !had.includes(x))) await api.post(`/users/${p.user_id}/grades`, { grade_id: id });
      for (const id of had.filter(x => !wanted.grades.includes(x))) await api.delete(`/users/${p.user_id}/grades/${id}`);
    }
    setWanted(null);
  }, 'Droits mis à jour');
  const canGrade = founder || !self, free = grades.filter(g => !(wanted?.grades || p.grades.map(x => x.id)).includes(g.id));
  const flip = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const saveSkills = patch => act(() => api.put(`/skills/staff/${p.user_id}`, patch), 'Enregistré');
  const mine = p.skills.map(s => s.id);
  const about = (
    <>
      <section className={CARD}>
        <h2 className="text-sm font-semibold text-ink-1">Grades</h2>
        {p.role === 'fondateur' && <p className="text-xs text-ink-3">Un fondateur a tous les droits : ses grades ne comptent que s'il cesse de l'être.</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          {now.map(id => p.grades.find(g => g.id === id) || grades.find(g => g.id === id)).filter(Boolean).map(g => <GradeTag key={g.id} grade={g} onRemove={canGrade && !busy ? () => want(now.filter(x => x !== g.id)) : null} />)}
          {!now.length && <span className="text-sm text-ink-3">Aucun grade.</span>}
        </div>
        {canGrade && free.length > 0 && (
          <select value="" disabled={busy} aria-label="Attribuer un grade" onChange={e => e.target.value && want([...now, Number(e.target.value)])} className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm">
            <option value="">Attribuer un grade…</option>{free.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
        {!canGrade && <p className="text-xs text-ink-3">Personne ne change ses propres grades.</p>}
      </section>
      <section className={CARD}>
        <h2 className="text-sm font-semibold text-ink-1">Équipes</h2>
        <p className="text-sm text-ink-2">{p.teams.length ? <span translate="no">{p.teams.map(t => t.name).join(', ')}</span> : 'Aucune équipe.'}</p>
        {founder && <Link to="/reglages/equipe?tab=equipes" className="text-xs text-primary-light hover:underline">Composer les équipes</Link>}
      </section>
      {p.role !== 'nouveau' && (
        <section className={CARD}>
          <h2 className="text-sm font-semibold text-ink-1">Compétences et langues</h2>
          {skills.length > 0 && <div role="group" aria-label="Compétences" className="flex flex-wrap gap-1.5">{skills.map(s => <Toggle key={s.id} own label={s.name} on={mine.includes(s.id)} disabled={!founder || busy} onClick={() => saveSkills({ skills: flip(mine, s.id) })} />)}</div>}
          <div role="group" aria-label="Langues" className="flex flex-wrap gap-1.5">{Object.entries(LANGS).map(([l, n]) => <Toggle key={l} own label={n} on={p.languages.includes(l)} disabled={(!founder && !self) || busy} onClick={() => saveSkills({ languages: flip(p.languages, l), ...(founder ? { skills: mine } : {}) })} />)}</div>
        </section>
      )}
      {p.role !== 'nouveau' && <section className={CARD}><h2 className="text-sm font-semibold text-ink-1">Absences</h2><Absences person={p.user_id} /></section>}
    </>
  );
  return (
    <RecordPage list="/reglages/equipe" listLabel="Équipe" icon={User} title={p.username} badge={<RoleBadge role={p.role} />} banner={wanted && <Draft p={p} wanted={wanted} grades={grades} busy={busy} onApply={apply} onDrop={() => setWanted(null)} />}
      actions={founder && p.role === 'nouveau' && !self && <button type="button" disabled={busy} onClick={() => setRole('support')} className={SECONDARY}>Accepter dans l'équipe</button>}
      tabs={[{ id: 'fiche', label: 'Fiche', content: about }, { id: 'droits', label: 'Ce que voit cette personne', content: <Rights p={p} /> }, ...(founder ? [{ id: 'activite', label: 'Activité', content: <Did id={p.user_id} /> }] : []), ...(founder || me?.permissions?.includes('view_audit') ? [{ id: 'historique', label: 'Historique', content: <RightsHistory user={p.user_id} /> }] : [])]}
      side={<>
        <Property label="Rôle" value={p.role} options={ROLES} onChange={founder && !self && !busy ? setRole : undefined} />
        <Property label="Présence" value={p.vacation_mode ? '1' : '0'} options={[{ value: '0', label: 'Présent' }, { value: '1', label: 'En vacances' }]} onChange={!self && !busy ? v => act(() => api.patch(`/users/${p.user_id}/vacation`, { vacation_mode: v === '1' }), v === '1' ? 'Mode vacances activé' : 'Mode vacances désactivé') : undefined} />
        <Property label="Arrivée">{fmtDate(p.first_login)}</Property>
        <Property label="Dernière connexion">{fmtDate(p.last_login)}</Property>
        <Property label="Identifiant"><span className="font-mono" translate="no">{p.user_id}</span></Property>
      </>} />
  );
}
