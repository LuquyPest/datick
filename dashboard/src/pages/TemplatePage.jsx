import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Loader2, Trash2 } from 'lucide-react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../App';
import DiscordPreview from '../components/DiscordPreview';
import EditorPage from '../components/EditorPage';
import MacroPlan from '../components/MacroPlan';
import ObjectPicker, { searchTickets } from '../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { STARTS } from '../data/templateStarts';
import useEditor from '../hooks/useEditor';
import { useStages } from '../hooks/useStages';
import { translateText } from '../i18n';
import { ask } from '../utils/ask';
import { SCOPE } from './Templates';

// « Modèles de réponse » → one template (v20): its text and its actions on the left; on the right, the
// same tried on a real ticket (utils/macroPlan.js): nothing is written nor sent there
const LIST = '/modeles', MAX = 2000, CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const VARS = [['username', 'Demandeur'], ['staff_name', 'Ton nom'], ['ticket_id', 'Numéro du ticket'], ['subject', 'Sujet du ticket'], ['date', 'Date du jour']];
const kept = a => { const out = Object.fromEntries(Object.entries(a || {}).filter(([, v]) => v)); return Object.keys(out).length ? out : null; };
const bodyOf = t => ({ name: t.name.trim(), content: t.content.trim(), subject: t.subject?.trim() || null, scope: t.scope, organizationId: t.organization_id || null, actions: kept(t.actions) });

function Trial({ form }) {
  const [ticket, setTicket] = useState(undefined), [plan, setPlan] = useState(null), [error, setError] = useState('');
  // Tried at once on the last ticket: another can be chosen
  useEffect(() => { let live = true; api.get('/tickets', { params: { status: 'open', page: 1 } }).then(r => { const t = r.data?.tickets?.[0]; if (live) setTicket(cur => (cur === undefined ? (t ? { id: t.id, name: `#${t.id} ${t.subject || ''}` } : null) : cur)); }).catch(() => { if (live) setTicket(null); }); return () => { live = false; }; }, []);
  const actions = JSON.stringify(kept(form.actions));
  useEffect(() => {
    if (!ticket) { setPlan(null); return undefined; }
    let live = true;
    const wait = setTimeout(() => api.post(`/tickets/${ticket.id}/template-preview`, { content: form.content, actions: JSON.parse(actions) })
      .then(r => { if (live) { setPlan(r.data); setError(''); } }).catch(err => { if (live) { setPlan(null); setError(err.response?.data?.error || 'Erreur'); } }), 350);
    return () => { live = false; clearTimeout(wait); };
  }, [ticket, form.content, actions]);
  return (
    <div className={`${CARD} space-y-3`}>
      <div className="space-y-1"><p className="text-xs text-ink-3">Ticket pour l'essai</p><ObjectPicker value={ticket || null} onPick={setTicket} search={searchTickets} label="Ticket pour l'essai" placeholder="Numéro, sujet ou demandeur" /></div>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      {ticket && plan && (<>
        <div role="region" aria-label="Le texte reçu" translate="no" className="max-h-72 overflow-y-auto rounded-lg border border-overlay/8 bg-[#313338]/40 px-3 py-2"><DiscordPreview text={plan.text || ''} /></div>
        {plan.tooLong && <p role="alert" className="text-xs text-red-400">{`Trop long une fois rempli (${MAX} caractères au plus)`}</p>}
        <MacroPlan actions={plan.actions} />
      </>)}
      <p className="text-xs text-ink-3">Un essai : rien n'est envoyé ni changé sur ce ticket. Une variable sans valeur, ou réservée à d'autres, reste vide.</p>
    </div>
  );
}

function Actions({ value, set, instance, tags }) {
  const stages = useStages(), put = patch => set(kept({ ...value, ...patch })), a = value || {};
  return (
    <section className={`${CARD} space-y-3`}>
      <div><h2 className="text-sm font-semibold text-ink-1">Actions à l'envoi</h2><p className="text-xs text-ink-3">Facultatif. Elles se font une fois la réponse partie, selon les droits de la personne qui l'envoie.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Statut</span>
          <select value={a.stage || ''} disabled={!!a.close} onChange={e => put({ stage: e.target.value })} className={BOX}><option value="">Statut inchangé</option>{stages.map(s => <option key={s.key} value={s.key} translate={s.builtin ? undefined : 'no'}>{s.label}</option>)}</select></label>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Priorité</span>
          <select value={a.priority || ''} onChange={e => put({ priority: e.target.value })} className={BOX}><option value="">Priorité inchangée</option><option value="low">Faible</option><option value="normal">Normal</option><option value="urgent">Urgent</option></select></label>
        {!instance && <label className="block space-y-1"><span className="block text-xs text-ink-3">Tag à ajouter</span>
          <select value={a.tagId || ''} onChange={e => put({ tagId: parseInt(e.target.value) || null })} className={BOX}><option value="">Aucun tag</option>{tags.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}</select></label>}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-2">
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!a.assignSelf} onChange={e => put({ assignSelf: e.target.checked })} className="accent-primary" />M'attribuer le ticket</label>
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!a.close} onChange={e => put({ close: e.target.checked, ...(e.target.checked ? { stage: null } : {}) })} className="accent-primary" />Fermer le ticket</label>
      </div>
    </section>
  );
}

export default function TemplatePage() {
  const { templateId } = useParams(), navigate = useNavigate(), { user } = useAuth(), { state } = useLocation();
  const [params] = useSearchParams(), start = STARTS.find(x => x.id === params.get('exemple')), box = useRef(null);
  const [subjects, setSubjects] = useState([]), [fields, setFields] = useState([]), [tags, setTags] = useState([]);
  useEffect(() => {
    const into = (set, url, pick) => api.get(url).then(r => { const l = pick(r.data); set(Array.isArray(l) ? l : []); }).catch(() => {});
    into(setSubjects, '/config', d => d?.ticketSubjects); into(setFields, '/fields', d => d); into(setTags, '/tags', d => d);
  }, []);
  // « Dupliquer » comes with the text to copy; the page stays mounted then, so this follows the address
  const empty = useMemo(() => ({ name: '', content: '', subject: null, scope: 'personal', actions: null, organization_id: null, ...(templateId === 'nouveau' ? state?.copy || start?.make(translateText) : {}) }), [templateId, state, start]);
  const { isNew, saved, form, failed, busy, dirty, open, act, set } = useEditor({ id: templateId, empty, bodyOf, missing: 'Modèle introuvable', read: () => api.get('/templates').then(r => r.data.find(x => String(x.id) === templateId)) });
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!form) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  const mayEdit = isNew || form.editable !== false, instance = form.scope === 'instance', ready = form.name.trim() && form.content.trim();
  const scopes = Object.entries(SCOPE).filter(([v]) => (isNew ? v !== 'instance' || (user?.isOwner && user?.spaceMode !== 'single') : instance ? v === 'instance' : v !== 'instance'));
  const save = () => act(() => (isNew ? api.post('/templates', bodyOf(form)) : api.patch(`/templates/${form.id}`, bodyOf(form))), isNew ? 'Modèle créé' : 'Modèle modifié',
    t => { open({ ...form, ...t, editable: true }); if (isNew) navigate(`${LIST}/${t.id}`, { replace: true }); });
  const remove = async () => await ask(`Supprimer le modèle « ${saved.name} » ?`) && act(() => api.delete(`/templates/${form.id}`), 'Modèle supprimé', () => { open(saved); navigate(LIST); });
  const copy = () => navigate(`${LIST}/nouveau`, { state: { copy: { name: `${form.name} (copie)`.slice(0, 100), content: form.content, subject: form.subject, actions: form.actions, scope: 'personal' } } });
  const insert = name => {
    const el = box.current, from = el?.selectionStart ?? form.content.length, to = el?.selectionEnd ?? from, text = `{{${name}}}`;
    if (form.content.length - (to - from) + text.length > MAX) return;
    set({ content: form.content.slice(0, from) + text + form.content.slice(to) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(from + text.length, from + text.length); });
  };
  return (
    <EditorPage list={LIST} listLabel="Modèles de réponse" title={form.name || 'Nouveau modèle'} dirty={dirty && mayEdit} scroll preview={<Trial form={form} />} previewLabel="Essai sur un ticket"
      badge={!isNew && <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-overlay/6 text-ink-3">{`${Number(form.use_count) || 0} utilisation(s)`}</span>}
      actions={<>
        {!isNew && <button type="button" onClick={copy} disabled={busy} className={SECONDARY}><Copy size={12} aria-hidden="true" />Dupliquer</button>}
        {!isNew && mayEdit && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        {mayEdit && <button type="button" onClick={save} disabled={busy || !ready || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le modèle' : 'Enregistrer'}</button>}
      </>}>
      {!mayEdit && <p role="status" className="rounded-xl border border-overlay/8 px-3 py-2 text-xs text-ink-2">Seule la personne qui l'a écrit, ou un fondateur, peut changer ce modèle. Duplique-le pour avoir le tien.</p>}
      <fieldset disabled={!mayEdit} className="min-w-0 space-y-4">
        <section className={`${CARD} space-y-3`}>
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom</span><input value={form.name} onChange={e => set({ name: e.target.value })} maxLength={100} placeholder="Demander une capture d'écran" className={BOX} /></label>
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Réponse</span><textarea ref={box} rows={9} value={form.content} onChange={e => set({ content: e.target.value })} maxLength={MAX} className={BOX} /></label>
          <div role="group" aria-label="Ajouter une variable" className="flex flex-wrap items-center gap-1.5 text-xs"><span className="text-ink-3">Ajouter une variable</span>
            {VARS.map(([v, l]) => <button key={v} type="button" onClick={() => insert(v)} className="px-2 py-1 rounded-lg border border-overlay/8 text-ink-2 hover:text-ink-1">{l}</button>)}
            {!instance && fields.map(f => f.variable && <button key={f.id} type="button" onClick={() => insert(f.variable)} translate="no" className="px-2 py-1 rounded-lg border border-overlay/8 text-ink-2 hover:text-ink-1">{f.label}</button>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1"><span className="block text-xs text-ink-3">Suggéré pour le sujet</span>
              <input list="modele-sujets" value={form.subject || ''} onChange={e => set({ subject: e.target.value })} maxLength={100} placeholder="Vide = tous les tickets" className={BOX} />
              <datalist id="modele-sujets">{subjects.map(s => <option key={s} value={s} />)}</datalist></label>
            <label className="block space-y-1"><span className="block text-xs text-ink-3">Pour qui</span>
              <select value={form.scope} disabled={instance && !isNew} onChange={e => set({ scope: e.target.value, ...(e.target.value === 'instance' ? { organization_id: null, actions: kept({ ...form.actions, tagId: null }) } : {}) })} className={BOX}>{scopes.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          </div>
          {form.organization_id && <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3"><span>Réservé aux tickets d'une organisation.</span><button type="button" onClick={() => set({ organization_id: null })} className="text-primary-light underline">Proposer partout</button></p>}
        </section>
        <Actions value={form.actions} set={actions => set({ actions })} instance={instance} tags={tags} />
      </fieldset>
    </EditorPage>
  );
}
