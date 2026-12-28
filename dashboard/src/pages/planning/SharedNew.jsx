import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import { translateText } from '../../i18n';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { useStaff } from '../../hooks/useStaff';
import EditorPage from '../../components/EditorPage';
import { PRIMARY } from '../../components/RecordPage';
import Members from '../../components/planning/Members';
import WeekTable from '../../components/planning/WeekTable';
import { READY } from '../../components/planning/ready';
import { CARD, FIELD, Field, fail } from '../../components/planning/shared';

// A shared planning from a start ready to use (v22.3): its week is seen beside, nothing is written before « Créer »
export default function SharedNew() {
  const founder = useAuth().user?.role === 'fondateur', navigate = useNavigate(), staff = useStaff();
  const [teams, setTeams] = useState([]), [pick, setPick] = useState(READY[0]), [f, setF] = useState(() => ({ name: translateText(READY[0].name), description: translateText(READY[0].description), userIds: [], teamIds: [] })), [touched, setTouched] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  useLeaveGuard(touched && !busy);
  if (!founder) return <Navigate to="/planning/communs" replace />;
  const set = o => { setF(x => ({ ...x, ...o })); setTouched(true); };
  // A name typed by hand stays; the one of the start before follows the choice
  const choose = r => { setF(x => ({ ...x, name: !x.name || x.name === translateText(pick.name) ? translateText(r.name) : x.name, description: !x.description || x.description === translateText(pick.description) ? translateText(r.description) : x.description })); setPick(r); };
  const slots = pick.slots.map(s => ({ ...s, title: translateText(s.title) }));
  const create = async () => {
    setBusy(true);
    try {
      const { id } = (await api.post('/planning/shared', { ...f, cover: pick.cover, maxHours: pick.maxHours })).data;
      const ok = !slots.length || await api.post(`/planning/shared/${id}/weeks`, { name: translateText('Semaine type'), slots }).then(() => true, () => false);
      if (ok) toast.success('Planning commun créé'); else toast.error('Le planning est créé, mais pas sa semaine type.');
      navigate(`/planning/communs/${id}${slots.length && ok ? '?onglet=semaines' : ''}`);
    } catch (err) { fail(err); setBusy(false); }
  };
  return (
    <EditorPage list="/planning/communs" listLabel="Plannings communs" title="Nouveau planning commun" said previewLabel="Sa semaine type"
      actions={<button type="button" onClick={create} disabled={busy || !f.name.trim()} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Créer le planning</button>}
      preview={slots.length ? <><WeekTable slots={slots} /><p className="text-xs text-ink-3">Tu pourras changer cette semaine, puis choisir la période où l'appliquer. Aucun créneau n'est posé à la création.</p></> : <p className="text-xs text-ink-3">Aucune semaine type : le planning s'ouvre vide.</p>}>
      <fieldset className={CARD}><legend className="float-left mb-3 w-full text-sm font-semibold text-ink-1">Un départ</legend>
        <div className="clear-both grid gap-2 sm:grid-cols-2">
          {READY.map(r => (
            <label key={r.id} className={`flex cursor-pointer gap-2.5 rounded-xl border p-3 has-focus-visible:outline-2 ${pick === r ? 'border-primary bg-primary/8' : 'border-overlay/8 hover:border-overlay/20'}`}>
              <input type="radio" name="depart" checked={pick === r} onChange={() => choose(r)} className="mt-0.5 shrink-0 accent-primary" />
              <span className="min-w-0"><span className="block text-xs font-semibold text-ink-1">{r.title}</span><span className="block text-xs text-ink-3">{r.text}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <section className={`${CARD} space-y-3`}>
        <Field label="Nom du planning commun"><input value={f.name} maxLength={80} onChange={e => set({ name: e.target.value })} placeholder="Nom (Astreinte, Permanence N1…)" className={`${FIELD} w-full`} /></Field>
        <Field label="Description du planning commun"><input value={f.description} maxLength={300} onChange={e => set({ description: e.target.value })} placeholder="Description (facultatif)" className={`${FIELD} w-full`} /></Field>
      </section>
      <section className={`${CARD} space-y-3`}><h2 className="text-sm font-semibold text-ink-1">Membres</h2><Members staff={staff} teams={teams} userIds={f.userIds} teamIds={f.teamIds} onChange={set} /></section>
    </EditorPage>
  );
}
