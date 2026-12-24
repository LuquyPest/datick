import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Mail } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../App';
import Absences from '../components/Absences';
import DataList, { eachRow } from '../components/DataList';
import GradeTag from '../components/GradeTag';
import InviteDialog, { ROLE_LABELS } from '../components/InviteDialog';
import { PRIMARY } from '../components/RecordPage';
import SkillsEditor from '../components/SkillsEditor';
import TeamFigures from '../components/TeamFigures';
import TeamsEditor from '../components/TeamsEditor';
import { fmtDate } from '../utils/format';
import RightsHistory from './team/RightsHistory';
import TeamOverview from './team/TeamOverview';

// Réglages → Équipe (v16.3): the people as a list, each with a record (PersonPage.jsx); the figures of
// the team, its teams and skills in the other tabs, for the founders. v20.2: what waits for someone, the
// absences and what was changed in the rights each have their tab
const ROLE_CLS = { fondateur: 'bg-primary/10 text-primary-light', support: 'bg-emerald-500/10 text-emerald-400', nouveau: 'bg-amber-500/10 text-amber-400' };
export const RoleBadge = ({ role }) => <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${ROLE_CLS[role] || ''}`}>{ROLE_LABELS[role] || role}</span>;

function People({ me, onInvite }) {
  const [users, setUsers] = useState(null), [grades, setGrades] = useState([]);
  const load = useCallback(() => Promise.all([api.get('/users'), api.get('/grades').catch(() => ({ data: [] }))])
    .then(([u, g]) => { setUsers((Array.isArray(u.data) ? u.data : []).map(x => ({ ...x, id: x.user_id }))); setGrades(Array.isArray(g.data) ? g.data : []); }).catch(() => setUsers(false)), []);
  useEffect(() => { load(); }, [load]);
  if (users === false) return <p className="text-sm text-ink-3">Indisponible.</p>;
  if (users === null) return <Loader2 size={18} className="animate-spin text-ink-4" />;
  const waiting = users.filter(u => u.role === 'nouveau').length;
  const columns = [
    { id: 'name', label: 'Personne', text: u => u.username, render: u => <span className="inline-flex flex-wrap items-center gap-2"><span translate="no">{u.username}</span>{u.id === me?.id && <span className="text-ink-3">(moi)</span>}{u.role === 'nouveau' && !!u.discord_has_role && <span className="px-1.5 py-0.5 rounded-sm text-[10px] bg-primary/10 text-primary-light">A le rôle support sur Discord</span>}</span> },
    { id: 'role', label: 'Rôle', text: u => ROLE_LABELS[u.role] || u.role, render: u => <RoleBadge role={u.role} /> },
    { id: 'grades', label: 'Grades', text: u => (u.grades || []).map(g => g.name).join(', '), render: u => (u.role === 'fondateur' ? <span className="text-ink-3">Tous les droits</span> : u.grades?.length ? <span className="inline-flex flex-wrap gap-1">{u.grades.map(g => <GradeTag key={g.id} grade={g} />)}</span> : <span className={u.role === 'support' ? 'text-amber-400' : 'text-ink-3'}>Sans grade</span>) },
    { id: 'away', label: 'Présence', text: u => (u.vacation_mode ? 'En vacances' : 'Présent'), render: u => (u.vacation_mode ? <span className="text-sky-400">En vacances</span> : <span className="text-ink-3">Présent</span>) },
    { id: 'seen', label: 'Dernière connexion', text: u => fmtDate(u.last_login), sort: u => new Date(u.last_login || 0).getTime() },
  ];
  // A grade can be given to several people at once; the server keeps its limits (utils/gradePermissions.js)
  const give = async (rows, v) => { await eachRow(rows, u => api.post(`/users/${u.id}/grades`, { grade_id: Number(v) })); load(); };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-3"><span>{`${users.length} personne(s)`}</span>{waiting > 0 && <span className="ml-2 text-amber-400">{`${waiting} en attente`}</span>}</p>
        <button type="button" onClick={onInvite} className={PRIMARY}><Mail size={13} aria-hidden="true" />Inviter</button>
      </div>
      <DataList id="people" label="Membres de l'équipe" rows={users} columns={columns} href={u => `/reglages/equipe/${u.id}`} searchLabel="Chercher une personne" empty="Aucun utilisateur"
        filters={[{ id: 'role', label: 'Rôle', options: Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })), match: (u, v) => u.role === v },
          { id: 'grade', label: 'Grade', options: [{ value: 'aucun', label: 'Sans grade' }, ...grades.map(g => ({ value: String(g.id), label: g.name }))], match: (u, v) => (v === 'aucun' ? u.role === 'support' && !u.grades?.length : (u.grades || []).some(g => String(g.id) === v)) },
          { id: 'presence', label: 'Présence', options: [{ value: 'vacances', label: 'En vacances' }, { value: 'present', label: 'Présent' }], match: (u, v) => !!u.vacation_mode === (v === 'vacances') }]}
        actions={grades.length ? [{ id: 'grade', label: 'Attribuer un grade', options: grades.map(g => ({ value: String(g.id), label: g.name })), run: give }] : []} />
    </div>
  );
}

// Who is away and when: everyone's, for who manages the team (components/Absences.jsx)
function Away() {
  const [staff, setStaff] = useState([]);
  useEffect(() => { api.get('/users').then(r => setStaff((Array.isArray(r.data) ? r.data : []).filter(u => u.role !== 'nouveau'))).catch(() => {}); }, []);
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-3">
      <h2 className="text-sm font-semibold text-ink-1">Absences planifiées</h2>
      <p className="text-xs text-ink-3">Pendant une absence, la personne ne reçoit plus de ticket automatiquement. Le mode vacances s'active et se retire tout seul.</p>
      <Absences team staff={staff} />
    </section>
  );
}

const TABS = [['ensemble', 'Vue d\'ensemble'], ['gestion', 'Personnes'], ['absences', 'Absences'], ['equipes', 'Équipes', 'founder'], ['competences', 'Compétences', 'founder'], ['stats', 'Statistiques', 'founder'], ['historique', 'Historique', 'audit']];
// What the overview puts under « À regarder »
const waitingIn = d => [d.waiting, d.noGrade, d.invitations?.expired, d.invitations?.pending, d.unsafe, d.groups, d.emptyTeams, d.noTeam, d.idle].filter(l => l?.length).length;

export default function Equipe() {
  const { user: me } = useAuth(), founder = me?.role === 'fondateur';
  const [params, setParams] = useSearchParams(), [care, setCare] = useState(null), [inviting, setInviting] = useState(null);
  const open = TABS.filter(([, , need]) => !need || founder || (need === 'audit' && me?.permissions?.includes('view_audit')));
  const tab = open.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'gestion';
  const load = useCallback(() => api.get('/team-care').then(r => setCare(r.data?.counts ? r.data : false)).catch(() => setCare(false)), []);
  useEffect(() => { load(); }, [load, tab]);
  const invite = () => api.get('/grades').then(r => setInviting(Array.isArray(r.data) ? r.data : [])).catch(() => setInviting([]));
  const count = care ? waitingIn(care) : 0;
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Équipe</h1>
        <p className="text-sm text-ink-3 mt-0.5">Qui travaille dans l'espace, avec quels droits. Ouvre une personne pour voir ce qu'elle peut faire, et pourquoi.</p>
      </div>
      <div role="group" aria-label="Sections" className="flex flex-wrap gap-1 bg-surface-card border border-overlay/6 rounded-xl p-1 w-fit max-w-full">
        {open.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setParams(id === 'gestion' ? {} : { tab: id }, { replace: true })} className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium ${tab === id ? 'bg-primary/15 text-ink-1' : 'text-ink-3 hover:text-ink-1'}`}><span>{label}</span>{id === 'ensemble' && count > 0 && <span className="px-1.5 rounded-full text-[11px] font-semibold tabular-nums bg-amber-500/12 text-amber-400">{count}</span>}</button>)}
      </div>
      {inviting && <InviteDialog me={me} grades={inviting} onSent={load} onClose={() => { setInviting(null); load(); }} />}
      {tab === 'ensemble' ? (care ? <TeamOverview d={care} founder={founder} reload={load} onInvite={invite} /> : care === false ? <p className="text-sm text-ink-3">Indisponible.</p> : <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" />)
        : tab === 'gestion' ? <People me={me} onInvite={invite} /> : tab === 'absences' ? <Away /> : tab === 'historique' ? <RightsHistory /> : tab === 'equipes' ? <TeamsEditor /> : tab === 'competences' ? <SkillsEditor /> : <TeamFigures />}
    </div>
  );
}
