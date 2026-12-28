import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, History, LayoutTemplate, ListChecks, Loader2, Monitor, Plus, Send, Smartphone, Star, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { ClientSample } from '../../components/ClientPage';
import Folds from '../../components/Fold';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { DELAYS, SatisfactionHeader, TYPES } from '../../components/satisfaction';
import SortableList from '../../components/SortableList';
import { SurveyView } from '../../components/SurveyForm';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { translateText } from '../../i18n';
import { fmtDate } from '../../utils/format';

// The survey (utils/surveys.js): one part open at a time on the left, what the client gets on the right,
// a trial to oneself, and every version saved. A question changed here is asked from the next survey on
const SAMPLE = { api: null, sample: true, heading: 'h4' };
const STANDARD = { nps: 'Quelle est la probabilité que vous nous recommandiez à un proche ?', ces: 'Il a été facile de faire traiter ma demande.' };
const MODELS = [
  { id: 'note', title: 'Juste la note', text: 'La note et un commentaire, rien de plus : le plus de réponses possible.', questions: [] },
  { id: 'qualite', title: 'Qualité de la réponse', text: 'Le délai, la clarté, et ce qui peut être amélioré.', questions: [['yesno', 'Le délai vous a-t-il convenu ?'], ['rating', 'Les réponses étaient-elles claires ?'], ['text', 'Que pouvons-nous améliorer ?']] },
  { id: 'nps', title: 'Recommandation (NPS)', text: 'Le client vous recommanderait-il ? Une question connue, qui se compare.', questions: [['nps', STANDARD.nps], ['text', 'Pourquoi cette note ?']] },
  { id: 'ces', title: 'Facilité (CES)', text: 'A-t-il fallu beaucoup d\'efforts pour obtenir une réponse ?', questions: [['ces', STANDARD.ces], ['yesno', 'Votre demande est-elle réglée ?']] },
];
const pure = s => ({ delayMinutes: s.delayMinutes, mode: s.mode, externalUrl: s.externalUrl || '', questions: s.questions.map(q => ({ label: q.label, type: q.type })) });
const same = (a, b) => JSON.stringify(pure(a)) === JSON.stringify(pure(b));
const delayOf = m => DELAYS.find(([v]) => v === m)?.[1] || `${m} min après`;

function Preview({ draft, message }) {
  const [phone, setPhone] = useState(false), [value, setValue] = useState({ rating: 0, comment: '', answers: {} });
  const questions = draft.questions.map((q, i) => ({ ...q, id: `q${i + 1}` })).filter(q => q.label.trim());
  const [asks, link] = [message?.ask, message?.link];
  return (
    <section aria-label="Aperçu" className="min-w-0 space-y-2 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
      <div className="flex flex-wrap items-center gap-1">
        <h2 className="text-xs font-semibold text-ink-3 mr-auto">Tel que le client le voit</h2>
        {[[false, 'Ordinateur', Monitor], [true, 'Téléphone', Smartphone]].map(([v, label, Icon]) => (
          <button key={label} type="button" onClick={() => setPhone(v)} aria-pressed={phone === v} className={`tap inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs ${phone === v ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}><Icon size={13} aria-hidden="true" /><span>{label}</span></button>
        ))}
      </div>
      <div className="rounded-2xl border border-overlay/8 bg-base p-3 sm:p-4">
        <div className={`mx-auto space-y-4 ${phone ? 'max-w-80' : 'max-w-lg'}`}>
          <div className="space-y-1.5"><h3 className="text-xs text-ink-3">1. Le message</h3>
            {/* The words are the space's own, in the language of its clients */}
            <div translate="no" data-no-translate className="rounded-xl border-l-4 border-primary bg-surface-card px-3 py-2.5 text-sm text-ink-1 space-y-1.5 wrap-anywhere"><p className="font-semibold">{asks || '…'}</p><p className="text-xs text-ink-2">{draft.mode === 'external' ? (link || '').replace(/https?:\S+/, draft.externalUrl || '…') : link}</p></div>
            {draft.mode === 'builtin' && <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3"><span>Sur Discord, la note se donne aussi d'un clic sous le message.</span><span className="inline-flex gap-0.5" aria-hidden="true">{[1, 2, 3, 4, 5].map(n => <Star key={n} size={11} className="text-amber-400" />)}</span></p>}</div>
          <div className="space-y-1.5"><h3 className="text-xs text-ink-3">2. La page</h3>
            {draft.mode === 'external' ? <p className="rounded-xl border border-dashed border-overlay/12 p-4 text-xs text-ink-3">Le client ouvre ton outil. Ses réponses y restent : Datick ne les reçoit pas.</p> : (
              <div className="rounded-2xl border border-overlay/8 overflow-hidden" onClickCapture={e => { if (e.target.closest('a')) e.preventDefault(); }}><ClientSample value={SAMPLE}>
                <SurveyView info={{ space: message?.space || 'Support', brand: message?.brand, ticketId: 128, questions }} value={value} onChange={p => setValue(v => ({ ...v, ...p }))} onSend={() => {}} />
              </ClientSample></div>)}</div>
        </div>
      </div>
      <p className="text-xs text-ink-3">Ce que tu coches ici n'est envoyé nulle part.</p>
    </section>
  );
}

export default function SurveyEditor({ rights }) {
  const [params, setParams] = useSearchParams(), edits = rights.manages, keys = useRef(0);
  const [saved, setSaved] = useState(null), [draft, setDraft] = useState(null), [message, setMessage] = useState(null);
  const [versions, setVersions] = useState(null), [clash, setClash] = useState(null), [trial, setTrial] = useState(null), [busy, setBusy] = useState('');
  const keyed = s => ({ ...pure(s), questions: s.questions.map(q => ({ label: q.label, type: q.type, key: ++keys.current })) });
  const take = s => { setSaved({ ...pure(s), version: s.version }); setDraft(keyed(s)); setClash(null); };
  const readVersions = () => edits && api.get('/surveys/versions').then(r => setVersions(Array.isArray(r.data?.versions) ? r.data.versions : [])).catch(() => setVersions([]));
  useEffect(() => { api.get('/surveys/settings').then(r => { if (!Array.isArray(r.data?.questions)) throw new Error(); take(r.data); setMessage(r.data.message || null); }).catch(() => setSaved(false)); readVersions(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!saved && !!draft && !same(saved, draft);
  useLeaveGuard(dirty, { samePage: true });
  const header = <SatisfactionHeader here="/satisfaction/enquete" reads={rights.reads}>
    {edits && draft && <div className="flex flex-wrap items-center gap-1.5">
      {dirty && <span role="status" className="text-xs text-amber-400">Modifications non enregistrées</span>}
      {dirty && <button type="button" onClick={() => { setDraft(keyed(saved)); setClash(null); }} className={SECONDARY}>Annuler les modifications</button>}
      <button type="button" onClick={() => attempt()} disabled={!!busy} className={SECONDARY}>{busy === 'trial' ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} aria-hidden="true" />}Essayer sur moi</button>
      <button type="button" onClick={() => save(saved.version)} disabled={!!busy || !dirty} className={PRIMARY}>{busy === 'save' && <Loader2 size={12} className="animate-spin" />}Enregistrer</button></div>}
  </SatisfactionHeader>;
  if (saved === false) return <div className="p-4 sm:p-6 space-y-5 max-w-6xl">{header}<p role="alert" className="text-sm text-ink-3">Impossible de charger l'enquête.</p></div>;
  if (!draft) return <div className="p-4 sm:p-6 space-y-5 max-w-6xl">{header}<Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;

  const set = (k, v) => { setDraft(d => ({ ...d, [k]: v })); setTrial(null); };
  const list = fn => set('questions', fn(draft.questions));
  const edit = (i, patch) => list(l => l.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  async function save(expected) {
    setBusy('save');
    try { take((await api.put('/surveys/settings', { ...pure(draft), expected })).data); toast.success('Enquête enregistrée'); readVersions(); }
    catch (err) { const c = err.response?.status === 409 && err.response.data?.conflict; if (c) setClash(c); toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy('');
  }
  async function attempt() {
    setBusy('trial'); setTrial(null);
    try { setTrial((await api.post('/surveys/trial', pure(draft))).data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy('');
  }
  // A model or an old version fills what is written here; nothing is saved before « Enregistrer »
  const fill = (s, said) => { setDraft(d => keyed({ ...d, ...s })); setTrial(null); open('questions'); toast.success(said); };
  const part = params.get('partie') === 'aucune' ? null : ['envoi', 'questions', 'modeles', 'versions'].includes(params.get('partie')) ? params.get('partie') : 'questions';
  function open(id) { setParams(p => { const n = new URLSearchParams(p); if (id === 'questions') n.delete('partie'); else n.set('partie', id || 'aucune'); return n; }, { replace: true }); }
  const external = draft.mode === 'external';

  const items = [
    { id: 'envoi', title: 'Quand et avec quel outil', icon: Send, summary: <><span>{external ? 'Un lien vers mon outil' : 'Celle de Datick'}</span> · <span>{delayOf(draft.delayMinutes)}</span></>, content: (
      <fieldset disabled={!edits} className="space-y-3">
        <label className="block space-y-1 text-xs text-ink-3"><span>Envoyer l'enquête</span><select value={draft.delayMinutes} onChange={e => set('delayMinutes', Number(e.target.value))} className={INPUT}>
          {[...DELAYS, ...(DELAYS.some(([v]) => v === draft.delayMinutes) ? [] : [[draft.delayMinutes, delayOf(draft.delayMinutes)]])].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="block space-y-1 text-xs text-ink-3"><span>Quelle enquête</span><select value={draft.mode} onChange={e => set('mode', e.target.value)} className={INPUT}><option value="builtin">Celle de Datick</option><option value="external">Un lien vers mon outil</option></select></label>
        {external && <label className="block space-y-1 text-xs text-ink-3"><span>Adresse de l'enquête externe</span><input value={draft.externalUrl} onChange={e => set('externalUrl', e.target.value)} placeholder="https://forms.example.com/satisfaction" className={INPUT} /><span className="block">Le numéro du ticket est ajouté à l'adresse.</span></label>}
      </fieldset>) },
    { id: 'questions', title: 'Questions', icon: ListChecks, summary: external ? 'Posées par ton outil' : draft.questions.length ? `La note, un commentaire et ${draft.questions.length} question(s)` : 'La note et un commentaire', content: external ? <p className="text-xs text-ink-3">Avec un outil externe, les questions se règlent dans cet outil.</p> : (
      <fieldset disabled={!edits} className="space-y-3">
        <p className="text-xs text-ink-3">La note sur 5 et un commentaire sont toujours demandés. Ajoute jusqu'à 5 questions. Une question changée ne vaut que pour les prochaines enquêtes : les réponses déjà reçues gardent la leur.</p>
        <SortableList label="Questions de l'enquête" items={draft.questions} keyOf={q => q.key} nameOf={(q, i) => q.label || `Question ${i + 1}`} onMove={(from, to) => list(l => { const n = [...l]; n.splice(to, 0, ...n.splice(from, 1)); return n; })}>
          {(q, i) => (
            <div className="flex flex-wrap items-center gap-1.5 py-0.5">
              <input value={q.label} onChange={e => edit(i, { label: e.target.value })} maxLength={150} placeholder="Le délai vous a-t-il convenu ?" aria-label={`Question ${i + 1}`} className={`${INPUT} flex-1 min-w-40`} />
              <select value={q.type} onChange={e => edit(i, { type: e.target.value, label: q.label.trim() ? q.label : STANDARD[e.target.value] ? translateText(STANDARD[e.target.value]) : '' })} aria-label={`Type de la question ${i + 1}`} className={`${INPUT} w-auto! max-w-full`}>{Object.entries(TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <button type="button" onClick={() => list(l => l.filter((_, j) => j !== i))} aria-label={`Retirer la question ${i + 1}`} className="tap p-1.5 text-ink-3 hover:text-red-400"><Trash2 size={13} /></button>
            </div>
          )}
        </SortableList>
        {edits && draft.questions.length < 5 && <button type="button" onClick={() => list(l => [...l, { label: '', type: 'rating', key: ++keys.current }])} className={SECONDARY}><Plus size={12} aria-hidden="true" />Ajouter une question</button>}
      </fieldset>) },
    ...(edits ? [{ id: 'modeles', title: 'Modèles', icon: LayoutTemplate, summary: 'Des questions déjà écrites, à adapter', content: (
      <ul className="grid gap-2 sm:grid-cols-2">{MODELS.map(m => (
        <li key={m.id}><button type="button" onClick={() => fill({ mode: 'builtin', questions: m.questions.map(([type, label]) => ({ type, label: translateText(label) })) }, 'Modèle repris. Enregistre pour l\'appliquer.')} className="w-full h-full text-left rounded-xl border border-overlay/8 p-3 hover:border-overlay/20">
          <span className="block text-sm font-semibold text-ink-1">{m.title}</span><span className="block mt-1 text-xs text-ink-3">{m.text}</span></button></li>))}</ul>) },
      { id: 'versions', title: 'Versions', icon: History, summary: saved.version ? `version ${saved.version}` : 'Jamais modifiée depuis l\'historique', content: versions === null ? <Loader2 size={14} className="animate-spin text-ink-4" /> : !versions.length ? <p className="text-xs text-ink-3">La première version sera gardée au prochain enregistrement.</p> : (
        <ol className="divide-y divide-overlay/6">{versions.map(v => (
          <li key={v.number} className="py-3 space-y-1 text-xs"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold text-ink-1">{`Version ${v.number}`}</span>{v.number === saved.version && <span className="px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/10 text-emerald-400">En place</span>}
            <span className="text-ink-3">{v.at ? <><span translate="no">{v.by || '—'}</span> · <time>{fmtDate(v.at)}</time></> : 'Avant l\'historique'}</span>
            {v.settings && !same(v.settings, draft) && <button type="button" onClick={() => fill(pure(v.settings), 'Version reprise. Enregistre pour l\'appliquer.')} className={`${SECONDARY} ml-auto`}>Reprendre</button>}</div>
            {v.settings && <p className="text-ink-2">{v.settings.mode === 'external' ? <span>Un lien vers mon outil</span> : v.settings.questions.length ? <span translate="no" className="wrap-anywhere">{v.settings.questions.map(q => q.label).join(' · ')}</span> : <span>La note et un commentaire</span>}</p>}
            <p className="text-ink-3">{`${v.answered} réponse(s) sur ${v.sent} enquête(s) envoyée(s)`}</p></li>))}</ol>) }] : []),
  ];
  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-6xl">
      {header}
      {!edits && <p className="text-sm text-ink-3">Voici ce que reçoit le client quand son ticket est fermé. La changer demande la permission « Paramètres du bot ».</p>}
      {clash && (
        <section role="alert" className="rounded-2xl border border-amber-500/25 bg-amber-500/6 p-4 space-y-2">
          <p className="text-sm text-ink-1"><span translate="no">{clash.by || '—'}</span> <span>a enregistré une autre version pendant que tu écrivais. Rien n'est perdu.</span></p>
          <p className="text-xs text-ink-3">{clash.current.questions.length ? <span translate="no" className="wrap-anywhere">{clash.current.questions.map(q => q.label).join(' · ')}</span> : <span>La note et un commentaire</span>}</p>
          <div className="flex flex-wrap gap-1.5"><button type="button" onClick={() => { take(clash.current); readVersions(); }} className={SECONDARY}>Prendre la sienne</button><button type="button" disabled={!!busy} onClick={() => save(clash.current.version)} className={PRIMARY}>Enregistrer la mienne</button></div>
        </section>
      )}
      {trial && <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-3 text-sm text-ink-1">
        <span>{trial.sent === 'discord' ? 'Essai envoyé en message privé sur Discord.' : trial.sent === 'email' ? 'Essai envoyé à ton adresse e-mail.' : 'Aucun message n\'a pu t\'être envoyé, mais l\'essai s\'ouvre d\'ici.'}</span>
        <a href={trial.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary-light underline">Ouvrir l'essai<ExternalLink size={12} aria-hidden="true" /></a><span className="text-xs text-ink-3">Il n'entre dans aucun chiffre.</span></p>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] items-start">
        <div className="min-w-0"><Folds items={items} open={part} onOpen={open} /></div>
        <Preview draft={draft} message={message} />
      </div>
    </div>
  );
}
