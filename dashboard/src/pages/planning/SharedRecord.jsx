import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CalendarDays, Loader2, Plus, Trash2, Users } from 'lucide-react';
import api from '../../api';
import { ask } from '../../utils/ask';
import { useStaff } from '../../hooks/useStaff';
import RecordPage, { EditableText, PRIMARY, Property, SECONDARY } from '../../components/RecordPage';
import Attention from '../../components/planning/Attention';
import HistoryTab from '../../components/planning/HistoryTab';
import Members from '../../components/planning/Members';
import SlotDialog, { newSlotOn } from '../../components/planning/SlotDialog';
import WeeksTab from '../../components/planning/WeeksTab';
import { addDays } from '../../components/planning/model';
import { Dialog, SMALL, day, fail, when } from '../../components/planning/shared';

// The record of a shared planning (v22.3): what comes and what is to be settled, what repeats, its typical
// weeks, its history; its people and its rules on the right. Members read it; founders set it.
const LIST = 'divide-y divide-overlay/6 rounded-2xl border border-overlay/6 bg-surface-card';
const Line = ({ s, onOpen, lead }) => (
  <button type="button" onClick={() => onOpen(s)} className="flex w-full min-h-9 flex-wrap items-baseline gap-x-2 gap-y-0.5 px-4 py-2 text-left text-xs hover:bg-overlay/3">
    <span className="font-medium text-ink-1">{lead}</span> <span translate="no" className="min-w-0 wrap-anywhere text-ink-2">{s.title}</span>
    <span className="ml-auto">{s.username ? <span translate="no" className="text-ink-2">{s.username}</span> : <span className="text-amber-400">à pourvoir</span>}</span>
  </button>
);
export default function SharedRecord() {
  const { planningId } = useParams(), navigate = useNavigate(), staff = useStaff();
  const [data, setData] = useState(null), [skills, setSkills] = useState([]), [teams, setTeams] = useState([]), [slot, setSlot] = useState(null), [members, setMembers] = useState(null), [tick, setTick] = useState(0);
  const load = useCallback(async () => { try { const r = await api.get(`/planning/shared/${planningId}`); setData(r.data?.planning ? r.data : false); } catch (err) { setData(d => d || { error: err.response?.data?.error || 'Erreur' }); } }, [planningId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get('/skills').then(r => setSkills(Array.isArray(r.data?.skills) ? r.data.skills : [])).catch(() => {}); }, []);
  const founder = !!data?.canManage;
  useEffect(() => { if (founder) api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, [founder]);
  const refresh = async () => { await load(); setTick(t => t + 1); };
  if (data === null) return <div className="p-6"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (!data || data.error) return <div className="p-6 space-y-2 text-sm text-ink-3"><p>{data?.error || 'Planning introuvable'}</p><Link to="/planning/communs" className="text-primary-light underline">Plannings communs</Link></div>;
  const { planning: p, people, upcoming, repeated, weeks, calendars, covers, canManage } = data;
  const save = async o => {
    try { await api.put(`/planning/shared/${p.id}`, { ...p, ...o }); toast.success('Planning commun enregistré'); await refresh(); return true; } catch (err) { fail(err); if (err.response?.status === 409) await refresh(); return false; }
  };
  const remove = async () => {
    if (!await ask(`Supprimer le planning « ${p.name} » et ses créneaux ?`)) return;
    try { await api.delete(`/planning/shared/${p.id}`); toast.success('Planning commun supprimé'); navigate('/planning/communs'); } catch (err) { fail(err); }
  };
  const restore = async (s, k) => { try { await api.delete(`/planning/shared/${p.id}/slots/${s.id}/occurrences/${k}`); toast.success('Créneau rétabli'); await refresh(); } catch (err) { fail(err); } };
  const cover = p.cover === 'calendar' ? `c${p.calendarId}` : p.cover, options = [{ value: 'none', label: 'Aucune' }, { value: 'space', label: 'Celles de l\'espace' }, ...calendars.map(c => ({ value: `c${c.id}`, label: c.name }))];
  const tabs = [
    { id: 'venir', label: 'À venir', count: upcoming.length, content: (
      <>
        <Attention planningId={p.id} tick={tick} onFixed={load} />
        {upcoming.length ? <ul className={LIST}>{upcoming.map(s => <li key={s.key}><Line s={s} onOpen={setSlot} lead={when(s.startsAt, s.endsAt)} /></li>)}</ul>
          : <p className="text-sm text-ink-3">Aucun créneau dans les 30 prochains jours. {weeks.length > 0 ? <Link to="?onglet=semaines" className="text-primary-light underline">Appliquer une semaine type</Link> : <Link to="?onglet=semaines" className="text-primary-light underline">Écrire une semaine type</Link>}</p>}
      </>
    ) },
    { id: 'repetitions', label: 'Répétitions', count: repeated.length, content: repeated.length ? (
      <ul className="space-y-3">
        {repeated.map(s => (
          <li key={s.id} className={LIST}>
            <Line s={s} onOpen={setSlot} lead={<><span>Chaque semaine, prochaine fois :</span> <span>{when(s.startsAt, s.endsAt)}</span></>} />
            {(s.until || s.exceptions.length > 0) && <div className="space-y-1 px-4 py-2 text-xs text-ink-3">
              {s.until && <p>{`Jusqu'au ${day(`${s.until}T12:00:00`)}`}</p>}
              {s.exceptions.map(e => <p key={e.occurrence} className="flex flex-wrap items-center gap-2"><span>{day(e.at)}</span> {e.skipped ? <span>sauté</span> : <><span>changé :</span> <span>{when(e.startsAt, e.endsAt)}</span> {e.username ? <span translate="no">{e.username}</span> : <span>à pourvoir</span>}</>}<button type="button" onClick={() => restore(s, e.occurrence)} aria-label={`Rétablir le créneau du ${day(e.at)}`} className={SMALL}>Rétablir</button></p>)}
            </div>}
          </li>
        ))}
      </ul>
    ) : <p className="text-sm text-ink-3">Aucun créneau ne se répète.</p> },
    { id: 'semaines', label: 'Semaines types', count: weeks.length, content: <WeeksTab data={data} skills={skills} reload={refresh} /> },
    { id: 'historique', label: 'Historique', content: <HistoryTab key={tick} planning={p} onChange={refresh} /> },
  ];
  return (
    <>
      <RecordPage list="/planning/communs" listLabel="Plannings communs" icon={Users} title={p.name} onTitle={canManage ? name => save({ name }) : undefined} maxTitle={80}
        actions={<>
          <Link to={`/planning?de=shared:${p.id}`} className={SECONDARY}><CalendarDays size={13} aria-hidden="true" />Voir le planning</Link>
          {canManage && <button type="button" onClick={remove} className={SECONDARY}><Trash2 size={13} aria-hidden="true" />Supprimer</button>}
          <button type="button" onClick={() => setSlot(newSlotOn(addDays(new Date(), 1)))} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau créneau</button>
        </>}
        tabs={tabs} side={<>
          <div className="space-y-1 text-xs"><p className="text-ink-3">Description</p><EditableText value={p.description} label="Description du planning commun" max={300} placeholder="Aucune description" onSave={canManage ? description => save({ description }) : undefined} /></div>
          <Property label="Heures à couvrir" value={cover} options={canManage ? options : undefined} onChange={v => save(v.startsWith('c') ? { cover: 'calendar', calendarId: Number(v.slice(1)) } : { cover: v, calendarId: null })}>{covers ? <span translate="no">{covers.name}</span> : <span>Aucune</span>}</Property>
          {p.cover === 'space' && !covers && <p className="text-xs text-amber-400">L'espace n'a pas d'horaires : rien n'est surveillé.</p>}
          <Property label="Heures par semaine, au plus">{canManage ? <EditableText key={p.maxHours} value={p.maxHours} type="number" label="Heures par semaine, au plus" display={p.maxHours ? `${p.maxHours} h` : '—'} onSave={v => save({ maxHours: Number(v) })} /> : p.maxHours ? `${p.maxHours} h` : '—'}</Property>
          <p className="text-xs text-ink-3">Au-delà, la personne est signalée dans « À régler ». 0 : pas de limite.</p>
          <div className="space-y-1.5 border-t border-overlay/6 pt-3 text-xs">
            <p className="text-ink-3">{`${people.length} membre(s)`}</p>
            {data.teams.length > 0 && <p className="wrap-anywhere text-ink-2"><span>Équipes :</span> <span translate="no">{data.teams.map(t => t.name).join(', ')}</span></p>}
            <p className="wrap-anywhere text-ink-1" translate="no">{people.map(x => x.name).join(', ')}</p>
            {canManage && <button type="button" onClick={() => setMembers({ userIds: p.userIds, teamIds: p.teamIds })} className={SMALL}>Changer les membres</button>}
          </div>
        </>} />
      {slot && <SlotDialog planningId={p.id} slot={slot} skills={skills} onClose={() => setSlot(null)} onSaved={() => { setSlot(null); refresh(); }} />}
      {members && <Dialog title="Membres du planning" wide onClose={() => setMembers(null)}>
        <Members staff={staff} teams={teams} {...members} onChange={o => setMembers(m => ({ ...m, ...o }))} />
        <p className="text-xs text-ink-3">Qui sort du planning garde ses créneaux : ils apparaissent dans « À régler ».</p>
        <div className="flex gap-2"><button type="button" onClick={async () => { if (await save(members)) setMembers(null); }} className={PRIMARY}>Enregistrer les membres</button><button type="button" onClick={() => setMembers(null)} className={SECONDARY}>Annuler</button></div>
      </Dialog>}
    </>
  );
}
