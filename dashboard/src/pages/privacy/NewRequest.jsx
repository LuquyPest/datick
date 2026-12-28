import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import EditorPage from '../../components/EditorPage';
import ObjectPicker from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { Field, FIELD } from '../../components/planning/shared';
import { CARD } from '../../components/sla/shared';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { HOME, KIND, ORIGIN, day, searchMembers } from './shared';

// A request noted by hand, from a ticket (?ticket=…) or from the page of a person (?personne=…) (v23.5)
const LIST = `${HOME}?partie=demandes`;
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// A month later, or the last day of a shorter month: as the server counts it
const monthLater = s => { const [y, m, d] = s.split('-').map(Number), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10); };

export default function NewRequest() {
  const { user } = useAuth(), navigate = useNavigate(), [params] = useSearchParams(), ticket = params.get('ticket'), person = params.get('personne');
  const [f, setF] = useState(() => ({ kind: 'access', receivedOn: localDay(), subject: null, name: '', known: true, message: '', assigneeId: String(user?.id || ''), ticketId: null, origin: 'manual' }));
  const [start, setStart] = useState(ticket || person ? null : {}), [founders, setFounders] = useState([]), [touched, setTouched] = useState(false), [busy, setBusy] = useState(false);
  const set = patch => { setTouched(true); setF(x => ({ ...x, ...patch })); };
  useEffect(() => { api.get('/privacy/requests').then(r => setFounders(r.data?.founders || [])).catch(() => {}); }, []);
  useEffect(() => {
    if (!ticket && !person) return;
    api.get('/privacy/requests/start', { params: ticket ? { ticket } : { person } }).then(({ data }) => {
      setStart(data);
      setF(x => ({ ...x, origin: data.origin, ticketId: data.ticketId, receivedOn: data.receivedOn, known: !!data.subjectId, subject: data.subjectId ? { id: data.subjectId, name: data.subjectName || data.subjectId } : null, name: data.subjectId ? '' : data.subjectName || '' }));
    }).catch(err => { toast.error(err.response?.data?.error || 'Erreur'); setStart({}); });
  }, [ticket, person]);
  useLeaveGuard(touched);
  const who = f.known ? f.subject?.name : f.name.trim(), okDay = /^\d{4}-\d{2}-\d{2}$/.test(f.receivedOn) && f.receivedOn <= localDay();
  const save = async e => {
    e.preventDefault(); setBusy(true);
    try {
      const { data } = await api.post('/privacy/requests', { kind: f.kind, receivedOn: f.receivedOn, subjectId: f.known ? f.subject.id : null, subjectName: who, message: f.message, assigneeId: f.assigneeId || null, ticketId: f.ticketId, origin: f.origin });
      setTouched(false); toast.success('Demande notée'); navigate(`${HOME}/demandes/${data.id}`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const preview = (
    <div className={`${CARD} space-y-2 text-sm text-ink-2`}>
      <p className="font-semibold text-ink-1">{KIND[f.kind][1]}</p>
      <p className="wrap-anywhere">{who ? <span translate="no">{who}</span> : <span className="text-ink-3">Personne à choisir</span>}</p>
      {okDay && <p>{`Reçue le ${day(f.receivedOn)}, réponse attendue le ${day(monthLater(f.receivedOn))}`}</p>}
      {okDay && monthLater(f.receivedOn) < localDay() && <p className="text-xs text-red-400">Cette échéance est déjà passée.</p>}
      <p className="text-xs text-ink-3">{ORIGIN[f.origin]}</p>
      <p className="text-xs text-ink-3">Rien n'est envoyé à la personne, rien n'est exporté ni effacé : la demande est seulement suivie.</p>
    </div>
  );
  return (
    <EditorPage list={LIST} listLabel="Données personnelles" title="Nouvelle demande" said preview={preview} previewLabel="Ce qui sera suivi">
      {start === null ? <p role="status" className="flex min-h-60 items-center gap-2 text-sm text-ink-3"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Chargement…</p> : (
        <form onSubmit={save} className="space-y-4">
          <fieldset className={CARD}><legend className="float-left mb-3 w-full text-sm font-semibold text-ink-1">Ce que la personne demande</legend>
            <div className="clear-both grid gap-2 sm:grid-cols-2">
              {Object.entries(KIND).map(([k, [label, , text]]) => (
                <label key={k} className={`flex cursor-pointer gap-2.5 rounded-xl border p-3 has-focus-visible:outline-2 ${f.kind === k ? 'border-primary bg-primary/8' : 'border-overlay/8 hover:border-overlay/20'}`}>
                  <input type="radio" name="nature" checked={f.kind === k} onChange={() => set({ kind: k })} className="mt-0.5 shrink-0 accent-primary" />
                  <span className="min-w-0"><span className="block text-xs font-semibold text-ink-1">{label}</span><span className="block text-xs text-ink-3">{text}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <section className={`${CARD} space-y-3`} aria-labelledby="demande-personne">
            <h2 id="demande-personne" className="text-sm font-semibold text-ink-1">La personne</h2>
            {f.known ? <ObjectPicker value={f.subject} onPick={subject => set({ subject })} search={searchMembers} label="Personne qui fait la demande" placeholder="Nom ou adresse e-mail" />
              : <Field label="Nom de la personne"><input value={f.name} maxLength={150} onChange={e => set({ name: e.target.value })} className={`${FIELD} w-full`} /></Field>}
            <label className="flex items-start gap-2 text-xs text-ink-2"><input type="checkbox" checked={!f.known} onChange={e => set({ known: !e.target.checked })} className="mt-0.5 accent-primary" />Elle n'est pas connue de l'espace</label>
          </section>
          <section className={`${CARD} grid gap-3 sm:grid-cols-2`} aria-label="Suivi">
            <Field label="Reçue le" hint={ticket ? 'Le jour où le ticket a été ouvert : change-le si la demande est venue plus tard.' : undefined}><input type="date" required max={localDay()} value={f.receivedOn} onChange={e => set({ receivedOn: e.target.value })} className={`${FIELD} w-full`} /></Field>
            <Field label="Personne en charge" hint="Un fondateur : eux seuls ouvrent cette page."><select value={f.assigneeId} onChange={e => set({ assigneeId: e.target.value })} className={`${FIELD} w-full`}><option value="">Personne</option>{founders.map(x => <option key={x.id} value={x.id} translate="no">{x.name}</option>)}</select></Field>
            <div className="sm:col-span-2"><Field label="Ce qu'elle a écrit (facultatif)" hint="Le strict nécessaire pour traiter la demande."><textarea rows={4} maxLength={5000} value={f.message} onChange={e => set({ message: e.target.value })} className={`${FIELD} w-full`} /></Field></div>
          </section>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !who || !okDay} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Noter la demande</button>
            <button type="button" onClick={() => { setTouched(false); navigate(LIST); }} className={SECONDARY}>Annuler</button>
          </div>
        </form>
      )}
    </EditorPage>
  );
}
