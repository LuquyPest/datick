import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Check, Download, FileCheck2, Loader2, RotateCcw, UserX } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import ObjectPicker from '../../components/ObjectPicker';
import RecordPage, { EditableText, PRIMARY, Property, SECONDARY, TextBlock } from '../../components/RecordPage';
import { Dialog, Field, FIELD } from '../../components/planning/shared';
import { CARD } from '../../components/sla/shared';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import EraseDialog from './EraseDialog';
import { CHANNEL, HOME, KIND, LatePill, ORIGIN, STATE, StatePill, Who, day, left, searchMembers } from './shared';

// One request, from its arrival to its answer (v23.5): the person, what is done for them, what is answered.
// Datick writes nothing to the person and erases nothing by itself
const LIST = `${HOME}?partie=demandes`;
const when = d => fmtDate(d, { dateStyle: 'medium', timeStyle: 'short' });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const Gone = ({ children }) => <div className="space-y-2 p-6 text-sm text-ink-3"><p>{children}</p><Link to={LIST} className="text-primary-light underline">Données personnelles</Link></div>;

function Step({ n, title, done, children }) {
  return (
    <section className={`${CARD} space-y-3`} aria-labelledby={`suite-${n}`}>
      <h2 id={`suite-${n}`} className="flex items-center gap-2.5 text-sm font-semibold text-ink-1">
        <span aria-hidden="true" className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${done ? 'bg-emerald-500/12 text-emerald-400' : 'bg-overlay/8 text-ink-2'}`}>{done ? <Check size={13} /> : n}</span>
        <span>{title}</span>{done && <span className="sr-only">Fait</span>}
      </h2>
      {children}
    </section>
  );
}

function Identity({ r, act }) {
  const [how, setHow] = useState(''), [busy, setBusy] = useState(false);
  if (r.identity) return (
    <div className="flex flex-wrap items-start gap-3 text-sm text-ink-2">
      <p className="min-w-0 flex-1 basis-48">{r.identity.how && <span translate="no" className="block whitespace-pre-wrap wrap-anywhere">{r.identity.how}</span>}<span className="block text-xs text-ink-3"><span translate="no">{r.identity.by}</span>{' · '}<span>{when(r.identity.at)}</span></span></p>
      {r.state === 'open' && !r.erasedAt && <button type="button" onClick={() => act('identity', { verified: false })} className={SECONDARY}>Revenir dessus</button>}
    </div>
  );
  if (r.state !== 'open') return <p className="text-sm text-ink-3">Non vérifiée.</p>;
  return (
    <form onSubmit={async e => { e.preventDefault(); setBusy(true); await act('identity', { how }); setBusy(false); }} className="space-y-2">
      <Field label="Comment l'identité a été vérifiée" hint="Par exemple : rappel au numéro connu, réponse depuis son adresse habituelle. Ne garde pas de copie de pièce d'identité ici.">
        <input value={how} maxLength={500} onChange={e => setHow(e.target.value)} className={`${FIELD} w-full`} /></Field>
      <button type="submit" disabled={busy || !how.trim()} className={PRIMARY}>{busy ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}Identité vérifiée</button>
    </form>
  );
}

const TODO = {
  access: 'Prépare une copie de tout ce que l\'espace garde sur elle, relis-la, puis envoie-la-lui.', portability: 'Prépare le fichier de ses données, relis-le, puis envoie-le-lui.', erasure: 'Regarde ce qui serait supprimé, puis confirme.',
  rectification: 'Corrige ce qui est faux sur sa fiche ou dans ses tickets, puis note ce qui a changé.', objection: 'Arrête l\'usage qu\'elle refuse, puis note ce qui a été fait.', restriction: 'Mets ses données de côté sans les supprimer, puis note comment.',
};
function Work({ r, reload, patch }) {
  const [busy, setBusy] = useState(false), [erasing, setErasing] = useState(false);
  const open = r.state === 'open', ready = open && r.subjectId && r.identity;
  const download = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/privacy/requests/${r.id}/export`, {}, { responseType: 'blob' }), url = URL.createObjectURL(res.data);
      const a = Object.assign(document.createElement('a'), { href: url, download: `demande-${r.id}.json` });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast.success('Export prêt'); await reload();
    } catch (err) {
      let error = 'Erreur';
      try { error = JSON.parse(await err.response.data.text()).error || error; } catch { /* no answer to read */ }
      toast.error(error);
    }
    setBusy(false);
  };
  if (r.erasedAt) return <p className="text-sm text-ink-2">{`Données effacées le ${when(r.erasedAt)}. La demande ne garde plus rien de cette personne.`}</p>;
  return (
    <div className="space-y-3">
      {open && <p className="text-sm text-ink-2">{TODO[r.kind]}</p>}
      {open && !r.subjectId && <p className="text-xs text-amber-400">Cette personne n'est reliée à rien dans l'espace : choisis-la à droite si elle y a des données.</p>}
      {open && r.subjectId && !r.identity && ['access', 'portability', 'erasure'].includes(r.kind) && <p className="text-xs text-amber-400">Vérifie d'abord son identité.</p>}
      {open && r.subjectId && (
        <div className="flex flex-wrap gap-2">
          {r.kind === 'erasure' && <button type="button" disabled={!ready} onClick={() => setErasing(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-500/8 disabled:opacity-50"><UserX size={13} aria-hidden="true" />Voir ce qui serait effacé</button>}
          {['access', 'portability', 'erasure'].includes(r.kind) && <button type="button" disabled={!ready || busy} onClick={download} className={r.kind === 'erasure' ? SECONDARY : PRIMARY}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Download size={13} aria-hidden="true" />}Exporter ses données (JSON)</button>}
          <Link to={`${HOME}?partie=personne&id=${encodeURIComponent(r.subjectId)}`} className={SECONDARY}>Voir ce que l'espace garde</Link>
        </div>
      )}
      <div className="space-y-1 text-sm text-ink-2"><p className="text-xs text-ink-3">Ce qui a été fait</p>
        <EditableText multiline label="Ce qui a été fait" value={r.handledNote || ''} placeholder={r.handledAt ? 'Export préparé.' : 'Rien de noté.'} onSave={open && !r.clearedAt ? v => patch({ handledNote: v }) : undefined} /></div>
      {erasing && <EraseDialog request={r} onClose={() => setErasing(false)} onChanged={reload} onDone={() => { setErasing(false); reload(); }} />}
    </div>
  );
}

const BLANK = { state: 'answered', channel: '', answeredOn: today(), answer: '', proof: '' };
function Answer({ r, act }) {
  const [f, setF] = useState(() => ({ ...BLANK, answer: r.answer || '', proof: r.proof || '' })), [busy, setBusy] = useState(false), [touched, setTouched] = useState(false);
  useLeaveGuard(touched && r.state === 'open');
  const set = patch => { setTouched(true); setF(x => ({ ...x, ...patch })); };
  if (r.state !== 'open') return (
    <div className="space-y-2 text-sm text-ink-2">
      <p><span>{STATE[r.state][0]}</span>{r.answeredOn && <>{' · '}<span>{day(r.answeredOn)}</span></>}{r.answerChannel && <>{' · '}<span>{CHANNEL[r.answerChannel]}</span></>}{r.late && <>{' · '}<span className="text-red-400">après l'échéance</span></>}</p>
      {r.answer && <p translate="no" className="whitespace-pre-wrap wrap-anywhere">{r.answer}</p>}
      {r.proof && <p className="text-xs text-ink-3"><span>Preuve :</span> <span translate="no" className="wrap-anywhere">{r.proof}</span></p>}
    </div>
  );
  const gone = !!(r.erasedAt || r.clearedAt), out = f.state === 'withdrawn';
  const why = f.state === 'answered' && !r.identity && !gone ? 'Vérifie d\'abord l\'identité de la personne.' : f.state === 'answered' && !r.handledAt ? 'Fais d\'abord ce qui est demandé, ou note ce qui a été fait.' : '';
  const ok = out || (f.channel && f.answeredOn && !why && (gone || f.state !== 'refused' || f.answer.trim()) && (f.channel !== 'portal' || f.answer.trim()));
  const channels = Object.entries(CHANNEL).filter(([k]) => k !== 'portal' || (r.origin === 'portal' && !gone));
  return (
    <form onSubmit={async e => { e.preventDefault(); setBusy(true); if (await act('close', out ? { state: f.state, ...(gone ? {} : { answer: f.answer }) } : { state: f.state, channel: f.channel, answeredOn: f.answeredOn, ...(gone ? {} : { answer: f.answer, proof: f.proof }) })) setTouched(false); setBusy(false); }} className="space-y-3">
      <p className="text-xs text-ink-3">Datick n'écrit rien à la personne : réponds-lui par le moyen de ton choix, puis note-le ici.</p>
      <div role="radiogroup" aria-label="Comment la demande se termine" className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-ink-1">
        {['answered', 'refused', 'withdrawn'].map(s => <label key={s} className="inline-flex items-center gap-1.5"><input type="radio" name="fin" checked={f.state === s} onChange={() => set({ state: s })} className="accent-primary" />{s === 'withdrawn' ? 'Retirée par la personne' : STATE[s][0]}</label>)}
      </div>
      {!out && <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Moyen de la réponse"><select value={f.channel} onChange={e => set({ channel: e.target.value })} className={`${FIELD} w-full`}><option value="">À choisir</option>{channels.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Répondu le"><input type="date" min={r.receivedOn} max={today()} value={f.answeredOn} onChange={e => set({ answeredOn: e.target.value })} className={`${FIELD} w-full`} /></Field>
      </div>}
      {!gone && <Field label={f.state === 'refused' ? 'Motif du refus' : 'Réponse donnée'} hint={f.channel === 'portal' ? 'La personne lira ce texte dans son espace client.' : 'Pour vous seulement : un résumé suffit.'}>
        <textarea rows={3} maxLength={5000} value={f.answer} onChange={e => set({ answer: e.target.value })} className={`${FIELD} w-full`} /></Field>}
      {!gone && !out && <Field label="Preuve (facultatif)" hint="Où retrouver la réponse : numéro de recommandé, message du ticket, date de l'e-mail."><input value={f.proof} maxLength={500} onChange={e => set({ proof: e.target.value })} className={`${FIELD} w-full`} /></Field>}
      <p role="status" className="text-xs text-amber-400 empty:hidden">{out ? '' : why}</p>
      <button type="submit" disabled={busy || !ok} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Terminer la demande</button>
    </form>
  );
}

function Extend({ r, act, onClose }) {
  const [months, setMonths] = useState(2), [reason, setReason] = useState(''), [busy, setBusy] = useState(false);
  return (
    <Dialog title="Prolonger l'échéance" onClose={onClose}>
      <form onSubmit={async e => { e.preventDefault(); setBusy(true); if (await act('extend', { months, reason })) onClose(); else setBusy(false); }} className="space-y-3">
        <p className="text-sm text-ink-2">{`Aujourd'hui, la réponse est attendue le ${day(r.dueOn)}. Une seule prolongation est possible, et la personne doit en être prévenue avant cette date.`}</p>
        <Field label="Durée"><select value={months} onChange={e => setMonths(Number(e.target.value))} className={`${FIELD} w-full`}><option value={1}>Un mois de plus</option><option value={2}>Deux mois de plus</option></select></Field>
        <Field label="Motif" hint={r.origin === 'portal' ? 'La personne le lira dans son espace client.' : undefined}><textarea rows={3} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} className={`${FIELD} w-full`} /></Field>
        <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={onClose} className={SECONDARY}>Annuler</button><button type="submit" disabled={busy || !reason.trim()} className={PRIMARY}>Prolonger</button></div>
      </form>
    </Dialog>
  );
}

const FIELDS = { kind: 'nature', receivedOn: 'date de réception', subject: 'personne', message: 'texte de la demande', ticket: 'ticket', assignee: 'personne en charge', handled: 'ce qui a été fait' };
function Said({ e }) {
  const d = e.detail || {};
  const text = { created: 'Demande reçue', identity: 'Identité vérifiée', identity_undone: 'Vérification de l\'identité retirée', handled: 'Ce qui a été fait est noté', exported: 'Export préparé', forgotten: 'Nom et textes retirés après l\'effacement', cleared: 'Nom et textes retirés avec le temps', answered: 'Réponse donnée', refused: 'Demande refusée', withdrawn: 'Demande retirée', reopened: 'Demande rouverte' }[e.kind];
  if (e.kind === 'changed') return <><span>Modifiée :</span>{' '}{(d.fields || []).map((f, i) => <React.Fragment key={f}>{i > 0 && ', '}<span>{FIELDS[f] || f}</span></React.Fragment>)}</>;
  if (e.kind === 'extended') return `Prolongée jusqu'au ${day(d.dueOn)}`;
  if (e.kind === 'erased') return `Données effacées : ${d.tickets} ticket(s), ${d.messages} message(s) ailleurs, ${d.files} fichier(s)`;
  if (e.kind === 'alert') return d.daysLeft < 0 ? 'Fondateurs prévenus : échéance dépassée' : 'Fondateurs prévenus : échéance proche';
  return text || e.kind;
}

export default function RequestPage() {
  const { requestId } = useParams(), [data, setData] = useState(null), [extending, setExtending] = useState(false);
  const url = `/privacy/requests/${requestId}`;
  const load = useCallback(() => api.get(url).then(r => setData(r.data?.request ? r.data : false)).catch(err => setData(x => (err.response?.status === 404 ? 'none' : x || false))), [url]);
  useEffect(() => { setData(null); load(); }, [load]);
  if (data === null) return <div className="p-6"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (data === 'none') return <Gone>Demande introuvable</Gone>;
  if (!data) return <Gone>Indisponible.</Gone>;
  const r = data.request, open = r.state === 'open', gone = !!(r.erasedAt || r.clearedAt);
  // Changed by somebody else: nothing is written, the page shows the request as it is and keeps what is being typed
  const send = async call => {
    try { setData((await call()).data); return true; } catch (err) {
      const late = err.response?.status === 409 && err.response.data?.conflict;
      toast.error(late ? 'Cette demande a changé entre-temps : relis-la, puis recommence' : err.response?.data?.error || 'Erreur');
      if (late) load();
      return false;
    }
  };
  const patch = body => send(() => api.patch(url, { ...body, version: r.version })), act = (what, body = {}) => send(() => api.post(`${url}/${what}`, { ...body, version: r.version }));
  const tabs = [
    { id: 'suivi', label: 'Suivi', content: <>
      <TextBlock title="Ce qu'elle demande" value={r.message || ''} placeholder={gone ? 'Texte retiré.' : 'Rien de noté.'} onSave={open && !gone ? v => patch({ message: v }) : undefined} />
      <Step n={1} title="Vérifier son identité" done={!!r.identity}><Identity key={r.identity?.at || 'none'} r={r} act={act} /></Step>
      <Step n={2} title="Faire ce qui est demandé" done={!!r.handledAt}><Work r={r} reload={load} patch={patch} /></Step>
      <Step n={3} title="Répondre et terminer" done={!open}><Answer key={r.state} r={r} act={act} /></Step>
    </> },
    { id: 'historique', label: 'Historique', content: (
      <ol className="divide-y divide-overlay/5 rounded-2xl border border-overlay/6 bg-surface-card">
        {data.history.map(e => <li key={e.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-4 py-2.5 text-xs"><div className="min-w-0 flex-1 text-ink-1"><Said e={e} /></div><span className="text-ink-3">{e.auto ? 'Datick' : <span translate="no">{e.by}</span>}</span><time className="text-ink-3">{when(e.at)}</time></li>)}
      </ol>) },
  ];
  return (
    <>
      <RecordPage list={LIST} listLabel="Données personnelles" icon={FileCheck2} title={KIND[r.kind][1]} said badge={<span className="inline-flex flex-wrap gap-1"><StatePill r={r} /><LatePill r={r} soon={data.soon} /></span>}
        subtitle={<><span>{`n° ${r.id}`}</span>{' · '}<Who r={r} /></>}
        actions={!open && <button type="button" onClick={() => act('reopen')} className={SECONDARY}><RotateCcw size={13} aria-hidden="true" />Rouvrir</button>}
        tabs={tabs} sideLabel="Demande" side={<>
          <Property id="demande-nature" label="Nature" value={r.kind} options={Object.entries(KIND).map(([value, [label]]) => ({ value, label }))} onChange={open ? v => patch({ kind: v }) : undefined} />
          <Property label="Reçue le">{open ? <EditableText type="date" required label="Reçue le" value={r.receivedOn} display={day(r.receivedOn)} onSave={v => patch({ receivedOn: v })} /> : day(r.receivedOn)}</Property>
          <Property label="Échéance"><span className="block">{day(r.dueOn)}</span>{open && <span className={`block ${r.late ? 'text-red-400' : 'text-ink-3'}`}>{left(r)}</span>}</Property>
          {r.extendedMonths ? <Property label="Prolongée"><span className="block">{`de ${r.extendedMonths} mois`}</span>{r.extensionReason && <span translate="no" className="block text-ink-3">{r.extensionReason}</span>}</Property>
            : open && !r.late && !gone && <button type="button" onClick={() => setExtending(true)} className={SECONDARY}>Prolonger l'échéance</button>}
          <Property id="demande-charge" label="Personne en charge" value={String(r.assigneeId || '')} options={[{ value: '', label: 'Personne' }, ...data.founders.map(f => ({ value: String(f.id), label: f.name }))]} onChange={open ? v => patch({ assigneeId: v || null }) : undefined} />
          <Property label="Personne">{r.subjectId ? <Link to={`/profils/${encodeURIComponent(r.subjectId)}`} className="text-primary-light hover:underline"><Who r={r} /></Link> : <Who r={r} />}</Property>
          {open && !gone && !r.subjectId && <ObjectPicker onPick={p => p && patch({ subjectId: p.id })} search={searchMembers} label="Relier à une personne de l'espace" placeholder="Relier à une personne" />}
          {r.ticketId && <Property label="Ticket"><Link to={`/tickets/${r.ticketId}`} className="text-primary-light hover:underline">{`#${r.ticketId}`}</Link></Property>}
          <Property label="Origine">{ORIGIN[r.origin]}</Property>
          {data.others.length > 0 && <Property label="Ses autres demandes">{data.others.map(o => <Link key={o.id} to={`${HOME}/demandes/${o.id}`} className="block text-primary-light hover:underline">{`n° ${o.id}`}{' '}<span>{KIND[o.kind][0]}</span></Link>)}</Property>}
          <p className="border-t border-overlay/6 pt-3 text-xs text-ink-3">Un aide-mémoire, pas un avis juridique.</p>
        </>} />
      {extending && <Extend r={r} act={act} onClose={() => setExtending(false)} />}
    </>
  );
}
