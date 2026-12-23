import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Gavel, Loader2, Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import DataList from '../components/DataList';
import ObjectPicker, { INPUT } from '../components/ObjectPicker';
import RecordPage, { PRIMARY, Property, SECONDARY, TextBlock } from '../components/RecordPage';
import { HistoryTab } from '../components/services/History';
import NextStep, { openField } from '../components/services/NextStep';
import RecordLinks from '../components/services/RecordLinks';
import StageTrack, { Pill } from '../components/StageTrack';
import { windowText } from '../components/WindowField';
import { useStaff } from '../hooks/useStaff';
import { CAB_DECISION, CHANGE_STATUS, MEETING_STATUS, RISK, TONES, fromLocal, options, toLocal } from '../utils/changeLabels';
import { searchChanges } from '../utils/searchChanges';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';

// Comité des changements (v7, utils/cab.js): members, meetings, agenda, opinions and decisions.
// v15.4: first what awaits the opinion of the person, then the meetings; a page for each
const VOTE = { for: 'Pour', against: 'Contre', reserve: 'Réserve' };
const VOTE_TONE = { for: TONES.approved, against: TONES.refused, reserve: TONES.pending };
// v19.5: its way, read from its agenda — nothing more is stored
const STEPS = [{ id: 'agenda', label: 'Ordre du jour' }, { id: 'votes', label: 'Avis' }, { id: 'decide', label: 'Décisions' }, { id: 'notes', label: 'Compte rendu' }];
const AT = { meeting_agenda: 'agenda', meeting_votes: 'votes', meeting_decide: 'decide', meeting_hold: 'decide', meeting_notes: 'notes' };
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const fmt = d => fmtDate(d, { dateStyle: 'medium', timeStyle: 'short' });
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };

// One's opinion on a change: a click gives it, with the comment written beside
function Opinion({ mine, name, onVote }) {
  const [comment, setComment] = useState(mine?.comment || '');
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Mon avis sur « ${name} »`}>
      <span className="text-xs text-ink-3">Mon avis :</span>
      {Object.entries(VOTE).map(([k, l]) => <button key={k} type="button" aria-pressed={mine?.vote === k} onClick={() => onVote(k, comment)}
        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${mine?.vote === k ? VOTE_TONE[k] : 'border-overlay/10 text-ink-2 hover:text-ink-1 hover:border-overlay/25'}`}>{l}</button>)}
      <input value={comment} onChange={e => setComment(e.target.value)} maxLength={1000} placeholder="Commentaire, avant de cliquer" aria-label={`Commentaire sur « ${name} »`} className={`${INPUT} flex-1 min-w-48 w-auto!`} />
    </div>
  );
}
function Facts({ item }) {
  return <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">{item.risk && <Pill tone={TONES[item.risk]}>{RISK[item.risk]}</Pill>}<Pill tone={TONES[item.changeStatus] || TONES.draft}>{CHANGE_STATUS[item.changeStatus]}</Pill>{item.startsAt && <span>{windowText(item.startsAt, item.endsAt)}</span>}{item.assigneeName && <span translate="no">{item.assigneeName}</span>}</p>;
}
function Decide({ item, onDecide }) {
  const [note, setNote] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-overlay/6">
      <span className="text-xs text-ink-3">Décision du comité :</span>
      {Object.entries(CAB_DECISION).map(([k, l]) => <button key={k} type="button" onClick={async () => await ask(`${l} : changement #${item.changeId} ?`) && onDecide(k, note)} className={SECONDARY}>{l}</button>)}
      <input value={note} onChange={e => setNote(e.target.value)} maxLength={2000} placeholder="Note de la décision (facultatif)" aria-label={`Note de la décision sur « ${item.title} »`} className={`${INPUT} flex-1 min-w-48 w-auto!`} />
    </div>
  );
}
function DateField({ value, onSave }) {
  const [v, setV] = useState(null);
  if (!onSave) return <Property label="Date">{fmt(value)}</Property>;
  if (v === null) return <Property label="Date"><button type="button" onClick={() => setV(toLocal(value))} className="text-left hover:text-primary-light"><span className="sr-only">Modifier la date : </span><span>{fmt(value)}</span></button></Property>;
  return (
    <div className="space-y-2 rounded-xl border border-overlay/8 p-2.5">
      <label className="block text-[11px] text-ink-3">Date de la réunion<input type="datetime-local" autoFocus value={v} onChange={e => setV(e.target.value)} className={`${INPUT} mt-0.5`} /></label>
      <div className="flex gap-1.5"><button type="button" disabled={!v} onClick={async () => { if (await onSave(fromLocal(v)) !== false) setV(null); }} className={PRIMARY}>Enregistrer</button><button type="button" onClick={() => setV(null)} className={SECONDARY}>Annuler</button></div>
    </div>
  );
}

function Meeting({ id, me, founder }) {
  const navigate = useNavigate();
  const [m, setM] = useState(null);
  const [board, setBoard] = useState({ members: [], member: false });
  const [seen, setSeen] = useState(0);
  useEffect(() => { setM(null); api.get(`/cab/meetings/${id}`).then(r => setM(r.data)).catch(() => setM(false)); api.get('/cab').then(r => setBoard({ members: r.data.members || [], member: !!r.data.member })).catch(() => {}); }, [id]);
  if (m === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!m) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Réunion introuvable.</p><Link to="/comite" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  const url = `/cab/meetings/${id}`, canRun = founder || board.member;
  const act = async (call, ok) => { try { const r = await call; setM(r.data); setSeen(n => n + 1); if (ok) toast.success(ok); return r.data; } catch (err) { return failed(err); } };
  const set = canRun ? k => v => act(api.patch(url, { [k]: v }), 'Enregistré') : () => undefined;
  const del = async () => { if (!await ask(`Supprimer la réunion « ${m.title} » ?`)) return; try { await api.delete(url); navigate('/comite'); } catch (err) { failed(err); } };
  const decided = m.agenda.filter(a => a.decision).length;
  const next = {
    ...(canRun ? { meeting_agenda: ['Ajouter un changement', () => openField('ordre', 'reunion-ajouter')], meeting_hold: ['Marquer comme tenue', () => set('status')('held')], meeting_notes: ['Écrire', () => openField('compte-rendu', 'reunion-notes')] } : {}),
    ...(canRun ? { meeting_decide: ['Voir l\'ordre du jour', () => openField('ordre')] } : {}), ...(board.member ? { meeting_votes: ['Voir l\'ordre du jour', () => openField('ordre')] } : {}),
  };
  const agenda = (
    <>
      {canRun && m.status === 'planned' && <div id="reunion-ajouter" className="max-w-md"><ObjectPicker search={searchChanges(c => !['in_progress', 'done', 'cancelled'].includes(c.status) && !m.agenda.some(a => a.changeId === c.id))} label="Ajouter un changement à l'ordre du jour" placeholder="Ajouter un changement à l'ordre du jour : titre ou numéro" onPick={c => c && act(api.post(`${url}/agenda`, { changeId: c.id }), 'Ajouté à l\'ordre du jour')} /></div>}
      {m.agenda.length === 0 && <p className="text-sm text-ink-3">Aucun changement à l'ordre du jour.</p>}
      {m.agenda.map(a => {
        const mine = a.votes.find(v => String(v.userId) === String(me));
        return (
          <section key={a.changeId} className={`${CARD} space-y-2.5`}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold mr-auto"><Link to={`/changements/${a.changeId}`} className="text-ink-1 hover:text-primary-light" translate="no">{`#${a.changeId} ${a.title}`}</Link></h2>
              {a.decision && <Pill tone={TONES[a.decision]}>{CAB_DECISION[a.decision]}</Pill>}
              {!a.decision && canRun && m.status === 'planned' && <button type="button" onClick={() => act(api.delete(`${url}/agenda/${a.changeId}`))} aria-label={`Retirer le changement #${a.changeId}`} title="Retirer" className="tap text-ink-4 hover:text-red-400"><X size={13} /></button>}
            </div>
            <Facts item={a} />
            {a.votes.length > 0 && <ul className="space-y-1 text-xs">{a.votes.map(v => <li key={v.userId} className="flex flex-wrap items-center gap-2"><Pill tone={VOTE_TONE[v.vote]}>{VOTE[v.vote]}</Pill><span className="text-ink-1" translate="no">{v.username}</span>{v.comment && <span className="text-ink-3" translate="no">{v.comment}</span>}</li>)}</ul>}
            {!a.decision && board.member && m.status !== 'cancelled' && <Opinion mine={mine} name={a.title} onVote={(vote, comment) => act(api.post(`${url}/agenda/${a.changeId}/vote`, { vote, comment }), 'Avis enregistré')} />}
            {!a.decision && canRun && m.status !== 'cancelled' && <Decide item={a} onDecide={(decision, note) => act(api.post(`${url}/agenda/${a.changeId}/decide`, { decision, note }), CAB_DECISION[decision])} />}
            {a.decision && (a.decisionNote || a.decidedBy) && <p className="text-xs text-ink-3" translate="no">{[a.decisionNote, a.decidedBy].filter(Boolean).join(' · ')}</p>}
          </section>
        );
      })}
    </>
  );
  return (
    <RecordPage list="/comite" listLabel="Comité des changements" icon={Gavel} title={m.title} onTitle={set('title')} maxTitle={150} badge={<Pill tone={TONES[m.status]}>{MEETING_STATUS[m.status]}</Pill>}
      subtitle={fmt(m.startsAt)}
      actions={canRun && <>
        {m.status === 'planned' && m.next?.code !== 'meeting_hold' && <button type="button" onClick={() => set('status')('held')} className={SECONDARY}>Marquer comme tenue</button>}
        {m.status === 'planned' && <button type="button" onClick={() => set('status')('cancelled')} className={SECONDARY}>Annuler la réunion</button>}
        <button type="button" onClick={del} aria-label="Supprimer la réunion" title="Supprimer" className={`${SECONDARY} hover:text-red-400!`}><Trash2 size={13} aria-hidden="true" /></button>
      </>}
      banner={<><StageTrack steps={STEPS} current={AT[m.next?.code]} done={!m.next && m.status !== 'cancelled'} stopped={m.status === 'cancelled' ? MEETING_STATUS.cancelled : null} /><NextStep next={m.next} actions={next} /></>}
      tabs={[
        { id: 'ordre', label: 'Ordre du jour', count: m.agenda.length, content: agenda },
        { id: 'compte-rendu', label: 'Compte rendu', content: <TextBlock id="reunion-notes" title="Compte rendu" max={10000} value={m.notes} onSave={set('notes')} placeholder="Pas encore écrit." /> },
        { id: 'activite', label: 'Activité', content: <HistoryTab type="meeting" id={id} seen={seen} /> },
      ]}
      side={<>
        <DateField value={m.startsAt} onSave={set('startsAt')} />
        <Property label="Statut" value={m.status} options={options(MEETING_STATUS)} onChange={set('status')} />
        <Property label="Décisions">{`${decided} sur ${m.agenda.length}`}</Property>
        <Property label="Membres"><span translate="no">{board.members.map(x => x.username).join(', ') || '—'}</span></Property>
        <RecordLinks type="meeting" id={m.id} seen={seen} />
      </>} />
  );
}

function Waiting({ list, onVoted }) {
  if (!list.length) return null;
  const vote = async (w, v, comment) => { try { await api.post(`/cab/meetings/${w.meetingId}/agenda/${w.changeId}/vote`, { vote: v, comment }); toast.success('Avis enregistré'); onVoted(); } catch (err) { failed(err); } };
  return (
    <section aria-label="En attente de ton avis" className="space-y-2">
      <h2 className="text-sm font-semibold text-ink-1">{`${list.length} changement(s) attendent ton avis`}</h2>
      {list.map(w => (
        <div key={`${w.meetingId}-${w.changeId}`} className="rounded-2xl border border-primary/30 bg-primary/5 p-4 space-y-2.5">
          <p className="flex flex-wrap items-baseline gap-x-3 -my-1 text-sm"><Link to={`/changements/${w.changeId}`} className="inline-block py-1 font-semibold text-ink-1 hover:text-primary-light" translate="no">{`#${w.changeId} ${w.title}`}</Link><Link to={`/comite/${w.meetingId}`} className="inline-block py-1 text-xs text-ink-3 hover:text-ink-1 underline"><span translate="no">{w.meeting}</span> · {fmt(w.meetingAt)}</Link></p>
          <Facts item={w} />
          <Opinion name={w.title} onVote={(v, comment) => vote(w, v, comment)} />
        </div>
      ))}
    </section>
  );
}

function Members({ members, staff, canMembers, onToggle }) {
  const on = u => members.some(m => String(m.userId) === String(u));
  return (
    <section className={`${CARD} space-y-2`} aria-label="Membres du comité">
      <h2 className="text-sm font-semibold text-ink-1">Membres du comité</h2>
      <p className="text-xs text-ink-3">Chaque membre donne son avis sur les changements à l'ordre du jour.</p>
      {canMembers ? (
        <div className="flex flex-wrap gap-1.5">{staff.map(s => <button key={s.user_id} type="button" aria-pressed={on(s.user_id)} onClick={() => onToggle(String(s.user_id))} translate="no" className={`px-2.5 py-1.5 rounded-lg text-xs border ${on(s.user_id) ? 'border-primary/40 bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{s.username}</button>)}</div>
      ) : <p className="text-sm text-ink-1" translate="no">{members.map(m => m.username).join(', ') || '—'}</p>}
    </section>
  );
}

function NewMeeting({ onCreated, onCancel }) {
  const [f, setF] = useState({ title: '', startsAt: '' });
  const [busy, setBusy] = useState(false);
  const create = async e => { e.preventDefault(); setBusy(true); try { onCreated((await api.post('/cab/meetings', { title: f.title, startsAt: fromLocal(f.startsAt) })).data.id); } catch (err) { failed(err); setBusy(false); } };
  return (
    <form onSubmit={create} className={`${CARD} space-y-2 max-w-2xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Nouvelle réunion</h2>
      <input autoFocus value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} maxLength={150} placeholder="Comité du mardi" aria-label="Titre de la nouvelle réunion" className={INPUT} />
      <label className="block text-[11px] text-ink-3 max-w-xs">Date de la réunion<input type="datetime-local" value={f.startsAt} onChange={e => setF(x => ({ ...x, startsAt: e.target.value }))} className={`${INPUT} mt-0.5`} /></label>
      <div className="flex gap-1.5"><button type="submit" disabled={busy || !f.title.trim() || !f.startsAt} className={PRIMARY}>Planifier la réunion</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}

function Board({ user, founder }) {
  const navigate = useNavigate();
  const staff = useStaff();
  const [data, setData] = useState(null);
  const [off, setOff] = useState(false);
  const [adding, setAdding] = useState(false);
  const load = () => api.get('/cab').then(r => setData(r.data)).catch(err => { if (err.response?.status === 404) setOff(true); setData({ members: [], meetings: [], member: false }); });
  useEffect(() => { load(); }, []);
  const waiting = data?.waiting;
  const columns = useMemo(() => {
    const mine = m => (waiting || []).filter(w => w.meetingId === m.id).length;
    return [
      { id: 'title', label: 'Réunion', text: m => m.title },
      { id: 'date', label: 'Date', text: m => fmt(m.startsAt), sort: m => new Date(m.startsAt).getTime() },
      { id: 'status', label: 'Statut', text: m => MEETING_STATUS[m.status], sort: m => Object.keys(MEETING_STATUS).indexOf(m.status), render: m => <Pill tone={TONES[m.status]}>{MEETING_STATUS[m.status]}</Pill> },
      { id: 'items', label: 'Changements', text: m => String(m.items), sort: m => m.items },
      { id: 'mine', label: 'Avis à donner', text: m => (mine(m) ? String(mine(m)) : ''), sort: m => mine(m) || null },
    ];
  }, [waiting]);
  const filters = useMemo(() => [{ id: 'statut', label: 'Statut', options: options(MEETING_STATUS), match: (m, v) => m.status === v }], []);
  if (off) return (
    <div className="p-6 space-y-2 max-w-2xl">
      <h1 className="text-xl font-bold text-ink-1">Comité des changements</h1>
      <p className="text-sm text-ink-3">Le comité examine les changements : active d'abord les changements (menu Changements).</p>
    </div>
  );
  if (!data) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  const canRun = founder || data.member;
  const toggle = async uid => {
    const ids = data.members.map(m => String(m.userId));
    try { await api.put('/cab/members', { members: ids.includes(uid) ? ids.filter(x => x !== uid) : [...ids, uid] }); await load(); } catch (err) { failed(err); }
  };
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-ink-1">Comité des changements</h1>
        {canRun && !adding && <button type="button" onClick={() => setAdding(true)} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvelle réunion</button>}
      </div>
      {adding && <NewMeeting onCreated={id => navigate(`/comite/${id}`)} onCancel={() => setAdding(false)} />}
      <Waiting list={data.waiting || []} onVoted={load} />
      <DataList id="meetings" label="Réunions du comité" rows={data.meetings} columns={columns} filters={filters} href={m => `/comite/${m.id}`} searchLabel="Chercher une réunion" defaultSort="date:desc"
        empty="Aucune réunion. Le comité y examine les changements à l'ordre du jour, chaque membre donne son avis, puis il décide." />
      <Members members={data.members} staff={staff} canMembers={founder || !!user?.permissions?.includes('manage_settings')} onToggle={toggle} />
    </div>
  );
}

export default function Cab() {
  const { id } = useParams();
  const { user } = useAuth();
  const founder = user?.role === 'fondateur';
  return id ? <Meeting key={id} id={id} me={user?.id} founder={founder} /> : <Board user={user} founder={founder} />;
}
