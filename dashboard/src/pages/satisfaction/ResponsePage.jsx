import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Loader2, RotateCcw, Send, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import RecordPage, { EditableText, PRIMARY, Property, SECONDARY } from '../../components/RecordPage';
import { Answer, Rating, StateOf } from '../../components/satisfaction';
import { CARD } from '../../components/sla/shared';
import { SecretChoice } from '../../components/TicketSecrets';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { staffOptions, useStaff } from '../../hooks/useStaff';
import { fmtDate } from '../../utils/format';

// One answer: what was said, and for a low rating what is done about it (utils/satisfaction.js follow)
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';

function Contact({ r, onSent }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [secret, setSecret] = useState(null);
  useLeaveGuard(!!text.trim());
  const post = extra => api.post(`/tickets/${r.ticketId}/followup`, { content: text.trim(), ...extra });
  const send = async () => {
    setBusy(true);
    try {
      try { await post({}); } catch (err) {
        const types = err.response?.status === 409 && err.response.data?.secret?.types;
        if (!types) throw err;
        const choice = await new Promise(resolve => setSecret({ types, resolve }));
        setSecret(null);
        if (!choice) { setBusy(false); return; }
        await post({ secrets: choice });
      }
      setText(''); toast.success('Message envoyé'); onSent();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <div className="space-y-2">
      <label className="block space-y-1"><span className="block text-xs font-medium text-ink-2">Recontacter le client</span><textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={2000} className={BOX} /></label>
      <p className="text-xs text-ink-3">Le message part par le canal du client et reste dans le ticket. S'il est encore temps, le client peut rouvrir sa demande.</p>
      <button type="button" onClick={send} disabled={busy || !text.trim()} className={PRIMARY}>{busy ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} aria-hidden="true" />}Envoyer au client</button>
      {secret && <SecretChoice types={secret.types} internal={false} onChoice={secret.resolve} />}
    </div>
  );
}
const did = h => (h.action === 'ticket_followup' ? 'Client recontacté' : h.done === true ? 'Marquée comme traitée' : h.done === false ? 'Rouverte' : h.assignee ? `Confiée à ${h.assignee}` : h.assignee === null ? 'N\'est plus confiée à personne' : 'Note de suivi écrite');

export default function ResponsePage({ rights }) {
  const { id } = useParams(), staff = useStaff();
  const [r, setR] = useState(null), [busy, setBusy] = useState(false);
  const read = () => api.get(`/surveys/responses/${id}`).then(x => setR(x.data)).catch(() => setR(old => old || false));
  useEffect(() => { let live = true; setR(null); api.get(`/surveys/responses/${id}`).then(x => { if (live) setR(x.data); }).catch(() => { if (live) setR(false); }); return () => { live = false; }; }, [id]);
  if (r === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (!r) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Cette réponse n'existe pas, ou son ticket ne t'est pas ouvert.</p><Link to="/satisfaction/reponses" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  const follow = async (body, ok) => {
    setBusy(true);
    try { setR((await api.patch(`/surveys/responses/${r.id}/followup`, { ...body, expected: r.rev })).data); toast.success(ok); return true; }
    catch (err) {
      // Changed by someone else: what they wrote is shown, what was typed stays in its box
      if (err.response?.status === 409 && err.response.data?.conflict) setR(err.response.data.conflict);
      toast.error(err.response?.data?.error || 'Erreur'); return false;
    } finally { setBusy(false); }
  };
  const followed = r.low || r.rev > 0;
  const panel = followed && (
    <section aria-labelledby="suivi" className={`${CARD} space-y-4 ${r.state === 'new' ? 'border-amber-500/25' : ''}`}>
      <div className="flex flex-wrap items-center gap-2"><h2 id="suivi" className="text-sm font-semibold text-ink-1">Suivi de cette note basse</h2><StateOf state={r.state} />
        {rights.handles && <span className="ml-auto flex flex-wrap gap-1.5">
          {!r.doneAt && r.assigneeId !== String(rights.me) && <button type="button" disabled={busy} onClick={() => follow({ assigneeId: rights.me }, 'Note confiée')} className={SECONDARY}>Je m'en occupe</button>}
          {r.doneAt ? <button type="button" disabled={busy} onClick={() => follow({ done: false }, 'Note rouverte')} className={SECONDARY}><RotateCcw size={12} aria-hidden="true" />Rouvrir</button>
            : <button type="button" disabled={busy} onClick={() => follow({ done: true }, 'Note traitée')} className={PRIMARY}><Check size={12} aria-hidden="true" />Marquer comme traitée</button>}</span>}
      </div>
      {r.doneAt && <p className="text-xs text-ink-3">{`Traitée par ${r.doneBy || '—'} · ${fmtDate(r.doneAt)}`}</p>}
      {r.contactedAt && <p className="text-xs text-ink-3">{`Client recontacté par ${r.contactedBy || '—'} · ${fmtDate(r.contactedAt)}`}</p>}
      <Property id="confiee" label="Confiée à" value={r.assigneeId || ''} options={[...staffOptions(staff, 'Personne'), ...(r.assigneeId && !staff.some(s => String(s.user_id) === r.assigneeId) ? [{ value: r.assigneeId, label: r.assignee || r.assigneeId }] : [])]} onChange={rights.handles ? v => { if (!busy) follow({ assigneeId: v || null }, 'Enregistré'); } : undefined} />
      <div className="space-y-1"><h3 className="text-xs text-ink-3">Note de suivi, pour l'équipe</h3><div className="text-sm text-ink-2"><EditableText key={r.id} multiline max={2000} label="Note de suivi" value={r.note} placeholder={rights.handles ? 'Écrire ce qui a été fait' : 'Rien d\'écrit'} onSave={rights.handles ? v => follow({ note: v }, 'Enregistré') : undefined} /></div></div>
      {rights.handles && !r.contactedAt && !r.doneAt && (r.ticketStatus === 'closed' ? <Contact r={r} onSent={read} />
        : <p className="text-xs text-ink-2"><span>Le ticket a été rouvert : réponds au client depuis le ticket.</span> <Link to={`/tickets/${r.ticketId}`} className="text-primary-light underline">Ouvrir le ticket</Link></p>)}
    </section>
  );
  const answer = (
    <section aria-label="Réponse du client" className={`${CARD} space-y-4`}>
      <Rating value={r.rating} size={18} />
      {r.comment ? <blockquote translate="no" className="pl-3 border-l-2 border-amber-400/40 text-sm text-ink-1 whitespace-pre-wrap wrap-anywhere">{r.comment}</blockquote> : <p className="text-xs text-ink-3">Sans commentaire.</p>}
      {r.answers.length > 0 && <dl className="space-y-3 pt-3 border-t border-overlay/6">{r.answers.map((q, i) => <div key={i}><dt translate="no" className="text-xs text-ink-3 wrap-anywhere">{q.label}</dt><dd className="text-sm text-ink-1"><Answer type={q.type} value={q.value} /></dd></div>)}</dl>}
    </section>
  );
  const history = !r.history.length ? <p className="text-sm text-ink-3">Rien pour le moment.</p> : (
    <ol className={`${CARD} p-0! divide-y divide-overlay/5`}>{r.history.map(h => <li key={h.id} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2.5 text-xs"><span className="text-ink-1">{did(h)}</span><span className="text-ink-3" translate="no">{h.by}</span><time className="ml-auto text-ink-3">{fmtDate(h.at)}</time></li>)}</ol>
  );
  const own = v => <span translate="no">{v}</span>;
  return (
    <RecordPage list={r.low ? '/satisfaction/a-traiter?etat=attente' : '/satisfaction/reponses'} listLabel={r.low ? 'Notes basses' : 'Réponses'} icon={Star} title={r.subject || `#${r.ticketId}`} badge={followed && <StateOf state={r.state} />}
      actions={<Link to={`/tickets/${r.ticketId}`} className={SECONDARY}>Ouvrir le ticket</Link>}
      tabs={[{ id: 'reponse', label: 'Réponse', content: <>{answer}{panel}</> }, ...(followed ? [{ id: 'historique', label: 'Historique', count: r.history.length, content: history }] : [])]}
      side={<>
        <Property label="Ticket"><Link to={`/tickets/${r.ticketId}`} className="text-primary-light underline">{`#${r.ticketId}`}</Link></Property>
        <Property label="Demandeur">{own(r.owner)}</Property>
        {r.staff && <Property label="Pris en charge par">{own(r.staff)}</Property>}
        {r.team && <Property label="Équipe">{own(r.team)}</Property>}
        {r.organization && <Property label="Organisation">{own(r.organization)}</Property>}
        <Property label="Reçue le">{fmtDate(r.at)}</Property>
        {r.version !== null && <Property label="Enquête"><span>{`version ${r.version}`}</span></Property>}
        {r.others.length > 0 && <div className="pt-3 border-t border-overlay/6 space-y-1.5"><h3 className="text-xs text-ink-3">Ses autres notes</h3><ul className="space-y-1">{r.others.map(o => <li key={o.id}><Link to={`/satisfaction/reponses/${o.id}`} className="flex flex-wrap items-center gap-x-2 py-1 text-xs hover:text-primary-light"><Rating value={o.rating} size={10} /><span className="text-ink-3">{`#${o.ticketId}`}</span><time className="ml-auto text-ink-3">{fmtDate(o.at, { dateStyle: 'short' })}</time></Link></li>)}</ul></div>}
      </>} />
  );
}
