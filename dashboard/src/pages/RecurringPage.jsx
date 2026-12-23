import React, { useEffect, useState } from 'react';
import { Loader2, Play, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api';
import EditorPage, { StateBadge } from '../components/EditorPage';
import { DAYS, FREQ } from '../components/RecurringEditor';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import useEditor from '../hooks/useEditor';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';
import { translateText } from '../i18n';
import { RECURRING, templateOf } from '../components/catalog/templates';

// Catalogue → Tickets récurrents → one of them (v16.4), with its next openings
const LIST = '/reglages/recurrents', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const EMPTY = { name: '', content: '', frequency: 'weekly', weekday: 1, monthday: 1, time: '09:00', timezone: 'Europe/Paris', serviceId: null, subject: null, type: null, priority: null, teamId: null, skipIfOpen: true, active: true };
const bodyOf = r => Object.fromEntries(Object.keys(EMPTY).map(k => [k, typeof r[k] === 'string' ? r[k].trim() : r[k] ?? null]));
const Field = ({ label, children }) => <label className="block space-y-1"><span className="block text-xs text-ink-3">{label}</span>{children}</label>;

function Next({ form }) {
  const [got, setGot] = useState(null);
  const { frequency, weekday, monthday, time, timezone, active, skipIfOpen } = form;
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => api.post('/recurring/preview', { frequency, weekday, monthday, time, timezone }).then(r => { if (live) setGot(r.data); }).catch(err => { if (live) setGot({ error: err.response?.data?.error || 'Erreur' }); }), 300);
    return () => { live = false; clearTimeout(t); };
  }, [frequency, weekday, monthday, time, timezone]);
  return (
    <div className={`${CARD} space-y-2`} aria-live="polite">
      {!active && <p className="text-sm text-amber-400">La récurrence est inactive : aucun ticket ne s'ouvrira.</p>}
      {got === null ? <Loader2 size={14} className="animate-spin text-ink-4" /> : got.error ? <p className="text-sm text-amber-400">{got.error}</p>
        : <ol className={`space-y-1 text-sm ${active ? 'text-ink-1' : 'text-ink-3'}`}>{got.dates.map(d => <li key={d} className="tabular-nums">{fmtDate(d, { dateStyle: 'full', timeStyle: 'short' })}</li>)}</ol>}
      <p className="text-xs text-ink-3"><span>Les heures sont affichées dans ton fuseau.</span>{skipIfOpen && <>{' '}<span>Une ouverture est sautée si le ticket précédent est encore ouvert.</span></>}</p>
    </div>
  );
}

export default function RecurringPage() {
  const { recurringId } = useParams(), navigate = useNavigate();
  const [ctx, setCtx] = useState({ services: [], subjects: [], teams: [] });
  useEffect(() => {
    Promise.all([api.get('/catalog'), api.get('/teams/options'), api.get('/teams')].map(p => p.catch(() => ({ data: null }))))
      .then(([c, o, t]) => setCtx({ services: c.data?.services || [], subjects: o.data?.subjects || [], teams: t.data || [] }));
  }, []);
  // v19.2: « modele » starts from one already written
  const [params] = useSearchParams();
  const [start] = useState(() => (recurringId === 'nouveau' ? templateOf(RECURRING, params.get('modele'))?.make(translateText) : null));
  const find = (data, id) => data.recurring.find(r => String(r.id) === String(id));
  const { isNew, saved, form, failed, busy, dirty, open, act, set } = useEditor({ id: recurringId, empty: EMPTY, start, bodyOf, missing: 'Récurrence introuvable', read: () => api.get('/recurring').then(r => find(r.data, recurringId)) });
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!form) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const save = () => act(() => (isNew ? api.post('/recurring', bodyOf(form)) : api.put(`/recurring/${form.id}`, bodyOf(form))), isNew ? 'Récurrence créée' : 'Récurrence enregistrée', d => { open(find(d, isNew ? d.id : form.id)); if (isNew) navigate(`/reglages/recurrents/${d.id}`, { replace: true }); });
  const run = () => act(() => api.post(`/recurring/${form.id}/run`), d => `Ticket #${d.ticketId} ouvert`, d => open(find(d, form.id)));
  const remove = async () => await ask(`Supprimer la récurrence « ${saved.name} » ?`) && act(() => api.delete(`/recurring/${form.id}`), 'Récurrence supprimée', () => { open(saved); navigate(LIST); });
  const pick = (k, number) => e => set({ [k]: e.target.value ? (number ? Number(e.target.value) : e.target.value) : null });
  return (
    <EditorPage list={LIST} listLabel="Tickets récurrents" title={form.name || 'Nouveau ticket récurrent'} dirty={dirty} badge={!isNew && <StateBadge on={saved.active} yes="Active" no="Inactive" />} preview={<Next form={form} />} previewLabel="Prochaines ouvertures"
      actions={<>
        {!isNew && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        {!isNew && <button type="button" onClick={run} disabled={busy || dirty} className={SECONDARY}><Play size={12} aria-hidden="true" />Ouvrir maintenant</button>}
        <button type="button" onClick={save} disabled={busy || !form.name.trim() || !form.content.trim() || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer la récurrence' : 'Enregistrer'}</button>
      </>}>
      <section className={`${CARD} space-y-3`}>
        <h2 className="text-sm font-semibold text-ink-1">Le ticket</h2>
        <Field label="Nom de la récurrence"><input value={form.name} onChange={e => set({ name: e.target.value })} maxLength={80} placeholder="Contrôle des sauvegardes" className={BOX} /></Field>
        <Field label="Premier message du ticket"><textarea value={form.content} onChange={e => set({ content: e.target.value })} rows={4} maxLength={2000} placeholder="Vérifier que les sauvegardes de la nuit sont complètes." className={BOX} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Service du catalogue"><select value={form.serviceId || ''} onChange={pick('serviceId', true)} className={BOX}><option value="">Aucun</option>{ctx.services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Sujet du ticket"><select value={form.subject || ''} onChange={pick('subject')} className={BOX}><option value="">Celui du service, sinon le nom</option>{ctx.subjects.map(x => <option key={x} value={x}>{x}</option>)}</select></Field>
          <Field label="Type du ticket"><select value={form.type || ''} onChange={pick('type')} className={BOX}><option value="">Celui du service, sinon aucun</option><option value="incident">Incident</option><option value="request">Demande</option></select></Field>
          <Field label="Priorité du ticket"><select value={form.priority || ''} onChange={pick('priority')} className={BOX}><option value="">Celle du service, sinon normale</option><option value="low">Basse</option><option value="normal">Normale</option><option value="urgent">Urgente</option></select></Field>
          <Field label="Équipe du ticket"><select value={form.teamId || ''} onChange={pick('teamId', true)} className={BOX}><option value="">Selon les règles</option>{ctx.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        </div>
      </section>
      <section className={`${CARD} space-y-3`}>
        <h2 className="text-sm font-semibold text-ink-1">Quand</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Périodicité"><select value={form.frequency} onChange={e => set({ frequency: e.target.value })} className={BOX}>{FREQ.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          {form.frequency === 'weekly' && <Field label="Jour de la semaine"><select value={form.weekday} onChange={e => set({ weekday: Number(e.target.value) })} className={BOX}>{[1, 2, 3, 4, 5, 6, 0].map(i => <option key={i} value={i}>{DAYS[i]}</option>)}</select></Field>}
          {form.frequency === 'monthly' && <Field label="Jour du mois"><select value={form.monthday} onChange={e => set({ monthday: Number(e.target.value) })} className={BOX}>{Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>{`Le ${i + 1}`}</option>)}</select></Field>}
          <Field label="Heure"><input type="time" value={form.time} onChange={e => set({ time: e.target.value })} className={BOX} /></Field>
          <Field label="Fuseau horaire"><input value={form.timezone} onChange={e => set({ timezone: e.target.value })} translate="no" className={BOX} /></Field>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-2">
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!form.skipIfOpen} onChange={e => set({ skipIfOpen: e.target.checked })} className="accent-primary" />Attendre que le précédent soit fermé</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!form.active} onChange={e => set({ active: e.target.checked })} className="accent-primary" />Récurrence active</label>
        </div>
        {saved.lastTicketId && <p className="text-sm text-ink-3"><span>Dernier ticket ouvert :</span> <Link to={`/tickets/${saved.lastTicketId}`} className="text-primary-light hover:underline">{`#${saved.lastTicketId}`}</Link></p>}
      </section>
    </EditorPage>
  );
}
