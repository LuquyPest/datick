import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Copy, Loader2, Mail, Pencil, RotateCw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DataList from '../../components/DataList';
import RecordPage, { PRIMARY, Property, SECONDARY } from '../../components/RecordPage';
import { ask } from '../../utils/ask';
import { fmtDate } from '../../utils/format';
import { Bubble, PERSON, State, WHY, titleOf } from './shared';

// One message to the team (v21.3): where it stands, who got it, who did not and why
const UNSURE = 'Datick s\'est arrêté pendant cet envoi : le message a pu arriver. Il n\'est jamais renvoyé tout seul.';
const why = p => (p.status === 'unsure' ? UNSURE : p.status === 'failed' ? WHY[p.error] || WHY.other : p.status === 'skipped' ? 'L\'envoi a été arrêté avant.' : '');
const COLUMNS = [
  { id: 'name', label: 'Personne', text: p => p.name, render: p => <span translate="no">{p.name}</span> },
  { id: 'status', label: 'Résultat', text: p => PERSON[p.status]?.[0] || p.status, render: p => <span className={PERSON[p.status]?.[1]}>{PERSON[p.status]?.[0]}</span> },
  { id: 'why', label: 'Pourquoi', text: why },
  { id: 'at', label: 'Date', sort: p => p.at || '', text: p => (p.at ? fmtDate(p.at) : ''), render: p => p.at && <time className="tabular-nums whitespace-nowrap">{fmtDate(p.at)}</time> },
];
const FILTERS = [{ id: 'resultat', label: 'Résultat', options: Object.entries(PERSON).map(([value, [label]]) => ({ value, label })), match: (p, v) => p.status === v }];

export default function MessageRecord({ id }) {
  const [m, setM] = useState(null), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`/newsletter/${id}`).then(r => { setM(r.data); setFailed(''); }).catch(err => setFailed(err.response?.data?.error || 'Erreur')), [id]);
  useEffect(() => { setM(null); load(); }, [load]);
  // While it leaves, the page follows; the next question waits for the answer of the last one
  useEffect(() => { if (m?.status !== 'sending') return undefined; const t = setTimeout(load, 2000); return () => clearTimeout(t); }, [m, load]);
  if (failed && !m) return <div className="p-6 space-y-3"><p role="alert" className="text-sm text-ink-2">{failed}</p><Link to="/newsletter" className="text-sm text-primary-light hover:underline">Retour aux messages</Link></div>;
  if (!m) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const act = async (question, yes, path, ok) => {
    if (!await ask(question, yes)) return;
    setBusy(true);
    try { await api.post(`/newsletter/${id}/${path}`); toast.success(ok); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    await load(); setBusy(false);
  };
  const people = m.people || [], going = m.status === 'sending', waits = m.status === 'scheduled', gone = m.total - m.remaining;
  return (
    <RecordPage list="/newsletter" listLabel="Newsletter staff" icon={Mail} title={titleOf(m)} badge={<State m={m} />}
      subtitle={waits ? `Partira le ${fmtDate(m.sendAt)}` : m.startedAt ? `Parti le ${fmtDate(m.startedAt)}` : null}
      actions={<>
        {m.status === 'done' && m.retryable > 0 && <button type="button" disabled={busy} onClick={() => act(`Renvoyer ce message aux ${m.retryable} personne(s) qui ne l'ont pas reçu ? Les autres ne recevront rien.`, 'Renvoyer', 'retry', 'L\'envoi a repris')} className={PRIMARY}><RotateCw size={13} aria-hidden="true" />{`Reprendre les échecs (${m.retryable})`}</button>}
        {waits && <Link to={`/newsletter/${id}/modifier`} className={PRIMARY}><Pencil size={13} aria-hidden="true" />Modifier</Link>}
        {(waits || going) && <button type="button" disabled={busy} onClick={() => act(waits ? 'Annuler cet envoi ? Personne ne recevra le message.' : 'Arrêter l\'envoi ? Les personnes déjà servies gardent le message, les autres ne le recevront pas.', waits ? 'Annuler l\'envoi' : 'Arrêter l\'envoi', 'cancel', waits ? 'Envoi annulé' : 'Envoi arrêté')} className={SECONDARY}><Ban size={13} aria-hidden="true" />{waits ? 'Annuler l\'envoi' : 'Arrêter l\'envoi'}</button>}
        <Link to={`/newsletter/nouveau?depuis=${id}`} className={SECONDARY}><Copy size={13} aria-hidden="true" />Réutiliser</Link>
      </>}
      banner={going && (
        <div role="status" className="rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3 space-y-2 text-sm text-ink-1">
          <p>{`Envoi en cours : ${gone} sur ${m.total}`}</p>
          <div aria-hidden="true" className="h-1.5 rounded-full bg-overlay/8 overflow-hidden"><div className="h-full bg-primary" style={{ width: `${m.total ? (gone / m.total) * 100 : 0}%` }} /></div>
        </div>
      )}
      tabs={[
        ...(people.length ? [{ id: 'destinataires', label: 'Destinataires', count: people.length, content: <DataList id="newsletterpeople" label="Destinataires" rows={people} columns={COLUMNS} filters={FILTERS} searchLabel="Nom" empty={null} /> }] : []),
        { id: 'message', label: 'Message', content: <Bubble message={m} /> },
      ]}
      side={<>
        <Property label="Écrit par"><span translate="no">{m.by}</span></Property>
        {m.sendAt && <Property label="Programmé pour">{fmtDate(m.sendAt)}</Property>}
        {!waits && m.total > 0 && <>
          <Property label="Envoyés">{m.sent}</Property>
          <Property label="Échecs">{m.failed}</Property>
          {m.unsure > 0 && <Property label="Incertains">{m.unsure}</Property>}
        </>}
        {m.finishedAt && !going && <Property label="Terminé le">{fmtDate(m.finishedAt)}</Property>}
        {m.cancelledAt && <><Property label="Annulé le">{fmtDate(m.cancelledAt)}</Property><Property label="Annulé par"><span translate="no">{m.cancelledBy}</span></Property></>}
        {waits && <p className="text-xs text-ink-3">La liste des destinataires est faite au moment de l'envoi.</p>}
      </>} />
  );
}
