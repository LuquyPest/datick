import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarClock, Loader2, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import EditorPage from '../../components/EditorPage';
import { SOON, local } from '../../components/MessageForm';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { CARD } from '../../components/sla/shared';
import useEditor from '../../hooks/useEditor';
import { ask } from '../../utils/ask';
import { fmtDate } from '../../utils/format';
import { Bubble, MAX, contentOf, titleOf } from './shared';

// A message to the team, written on the left, as it will arrive on the right (v21.3). ?depuis= starts from another one
const LIST = '/newsletter';
const bodyOf = f => ({ subject: f.subject.trim(), message: f.message.trim(), sendAt: f.later && f.at ? new Date(f.at).toISOString() : null });
const formOf = n => ({ subject: n.subject || '', message: n.message, later: true, at: n.sendAt ? local(new Date(n.sendAt)) : '' });
const refusal = err => toast.error(err.response?.data?.error || 'Erreur');

function Audience({ a }) {
  if (!a) return null;
  const line = (label, names) => names.length > 0 && <li><span>{label}</span>{' : '}<span translate="no" className="text-ink-2 wrap-anywhere">{names.join(', ')}</span></li>;
  return (
    <section aria-labelledby="destinataires" className={CARD}>
      <h2 id="destinataires" className="text-sm font-semibold text-ink-1">{`${a.reachable} destinataire(s)`}</h2>
      <p className="text-xs text-ink-3 mt-1">Toute l'équipe présente, en message privé sur Discord.</p>
      <ul className="mt-2 space-y-1 text-xs text-ink-3">{line('Sans Discord, ne le recevront pas', a.noDiscord)}{line('Absents, non prévenus', a.away)}</ul>
    </section>
  );
}

export default function MessageEditor({ id }) {
  const navigate = useNavigate(), [params] = useSearchParams(), from = params.get('depuis');
  const [audience, setAudience] = useState(null), [trying, setTrying] = useState(false);
  const e = useEditor({
    id: from ? `${id}?${from}` : id, empty: { subject: '', message: '', later: false, at: '' }, bodyOf, missing: 'Ce message n\'attend plus : il est parti ou annulé',
    read: () => (id !== 'nouveau' ? api.get(`/newsletter/${id}`).then(r => (r.data.status === 'scheduled' ? formOf(r.data) : null))
      : api.get(`/newsletter/${parseInt(from, 10) || 0}`).then(r => ({ subject: r.data.subject || '', message: r.data.message }))),
  });
  const { form, set } = e, editing = id !== 'nouveau';
  useEffect(() => { api.get('/newsletter/audience').then(r => setAudience({ reachable: 0, noDiscord: [], away: [], ...r.data })).catch(() => null); }, []);
  if (e.failed) return <div className="p-6"><p role="alert" className="text-sm text-ink-2">{e.failed}</p></div>;
  if (!form) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const size = contentOf(form).length, short = form.message.trim().length < 5, tooLong = size > MAX, ready = !short && !tooLong && !e.busy;
  const title = editing ? titleOf(form) : 'Nouveau message';
  const leave = d => { e.open(form); navigate(`${LIST}/${d.id}`); };
  const tryIt = async () => {
    setTrying(true);
    try { await api.post('/newsletter/try', bodyOf(form)); toast.success('Essai envoyé : regarde tes messages privés Discord'); } catch (err) { refusal(err); }
    setTrying(false);
  };
  const send = async () => {
    if (form.later) {
      if (!form.at) { toast.error('Choisis une date'); return; }
      e.act(() => (editing ? api.put(`/newsletter/${id}`, bodyOf(form)) : api.post('/newsletter/schedule', bodyOf(form))), editing ? 'Message modifié' : 'Message programmé', leave);
      return;
    }
    if (!await ask(`Envoyer ce message maintenant à ${audience?.reachable ?? 0} personne(s) ? Une fois reçu, il ne peut pas être repris.`, 'Envoyer')) return;
    e.act(() => api.post('/newsletter/send', { ...bodyOf(form), background: true }), 'L\'envoi a commencé', leave);
  };
  const nobody = audience && !audience.reachable;
  return (
    <EditorPage list={LIST} listLabel="Newsletter staff" title={title} dirty={e.dirty} previewLabel="Comme il arrivera"
      actions={<>
        <button type="button" onClick={tryIt} disabled={!ready || trying} className={SECONDARY}>{trying && <Loader2 size={12} className="animate-spin" />}M'envoyer un essai</button>
        <button type="button" onClick={send} disabled={!ready || !audience || (nobody && !form.later)} className={PRIMARY}>{form.later ? <CalendarClock size={13} aria-hidden="true" /> : <Send size={13} aria-hidden="true" />}{editing ? 'Enregistrer' : form.later ? 'Programmer' : 'Envoyer…'}</button>
      </>}
      preview={<><Bubble message={form} /><Audience a={audience} /></>}>
      <section className={`${CARD} space-y-4`}>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Sujet (facultatif)</span><input value={form.subject} onChange={x => set({ subject: x.target.value })} maxLength={100} className={INPUT} /></label>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Message</span><textarea rows={10} value={form.message} onChange={x => set({ message: x.target.value })} aria-describedby="taille" className={INPUT} /></label>
        <p id="taille" className={`text-xs ${tooLong ? 'text-red-400' : 'text-ink-3'}`}>{tooLong ? `Trop long pour Discord : ${size} caractères sur ${MAX}, titre compris` : `${size} caractères sur ${MAX}, titre compris`}</p>
      </section>
      <fieldset className={`${CARD} space-y-3`}>
        <legend className="sr-only">Quand il part</legend>
        <p aria-hidden="true" className="text-sm font-semibold text-ink-1">Quand il part</p>
        {!editing && [[false, 'Maintenant'], [true, 'Plus tard']].map(([v, label]) => (
          <label key={label} className="flex items-center gap-2 text-sm text-ink-2"><input type="radio" name="quand" checked={form.later === v} onChange={() => set({ later: v })} className="accent-primary" />{label}</label>
        ))}
        {form.later && (
          <div className="space-y-2">
            <label className="block space-y-1"><span className="block text-xs text-ink-3">Envoyer le</span><input type="datetime-local" min={local(new Date(Date.now() + 2 * 60000))} value={form.at} onChange={x => set({ at: x.target.value })} className={INPUT} /></label>
            <div role="group" aria-label="Dates proposées" className="flex flex-wrap gap-1.5">{SOON.map(([label, when]) => <button key={label} type="button" onClick={() => set({ at: local(when()) })} className="px-2 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1">{label}</button>)}</div>
            <p className="text-xs text-ink-3">{form.at ? `Partira le ${fmtDate(new Date(form.at))}, à l'équipe présente ce jour-là.` : 'La liste des destinataires est faite au moment de l\'envoi.'}</p>
          </div>
        )}
      </fieldset>
    </EditorPage>
  );
}
