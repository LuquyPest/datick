import React, { useEffect, useState } from 'react';
import { AlertTriangle, Copy, FlaskConical, Loader2, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import DiscordPreview from '../components/DiscordPreview';
import EditorPage, { StateBadge } from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import DiscordWindow from '../components/forms/DiscordWindow';
import FormFields, { CHOICES, DISCORD_MAX } from '../components/forms/FormFields';
import SitePreview from '../components/forms/SitePreview';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { ask } from '../utils/ask';

// Réglages → Formulaires → one form (v16.2): its questions on the left; on the right the window of
// Discord or the page of the member space, which can be filled in to try it — no ticket is opened
const LIST = '/reglages/formulaires', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const NEW = { name: '', subject: null, active: true, fields: [], usedBy: [] };
const clean = fields => fields.map(f => ({ ...f, label: f.label.trim(), choices: CHOICES.includes(f.type) ? [...new Set((f.choices || []).map(c => c.trim()).filter(Boolean))] : [] }));
const bodyOf = f => ({ name: f.name.trim(), subject: f.subject || null, active: !!f.active,
  fields: clean(f.fields).map(({ id, key, label, type, choices, help, placeholder, required, min_length, max_length }) => ({ id, key, label, type, choices, help: help || '', placeholder: placeholder || '', required: !!required, min_length: min_length ?? null, max_length: max_length ?? null })) });
// What would be refused, said before saving
const problemsOf = fields => clean(fields).flatMap((f, i) => (!f.label ? [`Champ ${i + 1} : il manque un libellé.`]
  : CHOICES.includes(f.type) && (f.choices.length < 2 || f.choices.length > 25) ? [`« ${f.label} » : il faut de 2 à 25 choix.`]
    : f.min_length && f.max_length && f.min_length > f.max_length ? [`« ${f.label} » : la longueur minimale dépasse la maximale.`] : []));

function UsedBy({ form, others, enabled }) {
  const same = form.active ? others.find(f => f.active && (f.subject || null) === (form.subject || null)) : null;
  return (
    <section className={`${CARD} space-y-2 text-sm text-ink-2`}>
      <h2 className="text-sm font-semibold text-ink-1">Utilisé par</h2>
      {form.usedBy.length > 0 && (
        <ul className="space-y-1">
          {form.usedBy.map((u, i) => <li key={i}><span>Panel</span> <Link to={`/reglages/panels/${u.panelId}`} translate="no" className="text-primary-light underline">{u.panel}</Link>, <span>bouton</span> <strong translate="no" className="font-medium text-ink-1">{u.button}</strong>{!u.published && <span className="text-ink-3"> (non publié)</span>}</li>)}
        </ul>
      )}
      {!form.active ? <p>Le formulaire est inactif : seuls les boutons de panel ci-dessus le posent.</p>
        : !enabled ? <p><span>Les formulaires sont coupés pour cet espace : seuls ceux reliés à un bouton de panel sont posés.</span>{' '}<Link to="/reglages/fonctions?partie=ouverture" className="underline text-primary-light">Les activer dans « Fonctions facultatives »</Link></p>
          : <p>{form.subject ? 'Posé aussi en message privé et dans l\'espace membre à qui choisit ce sujet.' : 'Posé aussi en message privé et dans l\'espace membre, pour tous les sujets qui n\'ont pas leur formulaire.'}</p>}
      {same && <p className="flex items-start gap-1.5 text-amber-400"><AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" /><span>{`Le formulaire « ${same.name} » est déjà actif pour ce choix : un seul des deux sera posé.`}</span></p>}
    </section>
  );
}

// The form as it will be asked, and what the ticket would say
function Trial({ form }) {
  const [where, setWhere] = useState('discord'), [answers, setAnswers] = useState({}), [files, setFiles] = useState({}), [result, setResult] = useState(null), [busy, setBusy] = useState(false);
  const fields = clean(form.fields).map(f => ({ ...f, label: f.label || '…', showIf: null, default: '' }));
  const shape = fields.map(f => `${f.key}${f.type}${f.choices.join()}`).join();
  useEffect(() => { setAnswers({}); setFiles({}); setResult(null); }, [shape]);
  const button = form.usedBy[0];
  const run = async () => {
    setBusy(true);
    const given = { ...answers };
    if (where === 'site') for (const [k, list] of Object.entries(files)) given[k] = list.map(x => x.name);
    try { setResult((await api.post('/forms/try', { fields: bodyOf(form).fields, answers: given })).data); } catch (err) { setResult({ ok: false, error: err.response?.data?.error || 'Erreur' }); }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Où le formulaire est posé" className="inline-flex rounded-lg border border-overlay/8 p-0.5">
        {[['discord', 'Discord'], ['site', 'Espace membre']].map(([v, l]) => <button key={v} type="button" aria-pressed={where === v} onClick={() => setWhere(v)} className={`px-3 py-1.5 rounded-md text-xs font-medium ${where === v ? 'bg-primary/12 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>{l}</button>)}
      </div>
      {where === 'discord' ? <DiscordWindow title={(button?.button || form.name || '…').slice(0, 45)} fields={fields} answers={answers} setAnswers={setAnswers} askSubject={fields.length < DISCORD_MAX && !button?.subject} />
        : <SitePreview service={{ id: 'essai', fields, askMessage: true }} answers={answers} setAnswers={setAnswers} files={files} setFiles={setFiles} />}
      {where === 'discord' && fields.length >= DISCORD_MAX && <p className="text-xs text-ink-3">Avec 5 champs, la fenêtre n'a plus de place pour demander le sujet : un bouton sans sujet donne son nom au ticket.</p>}
      <button type="button" onClick={run} disabled={busy || !fields.length || problemsOf(form.fields).length > 0} className={SECONDARY}>{busy ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} aria-hidden="true" />}Essayer avec ces réponses</button>
      <div role="status">
        {result && (result.ok ? <div className="rounded-xl border border-overlay/8 p-3 space-y-1.5"><p className="text-xs font-semibold text-emerald-400">Accepté. Le ticket commencerait par :</p><DiscordPreview text={result.content} /></div>
          : <p className="rounded-xl border border-red-500/25 bg-red-500/6 p-3 text-sm text-ink-1">{result.error}</p>)}
      </div>
      <p className="text-xs text-ink-3">Essayer n'ouvre aucun ticket et n'envoie rien.</p>
    </div>
  );
}

export default function FormPage() {
  const { formId } = useParams(), navigate = useNavigate(), isNew = formId === 'nouveau';
  const [saved, setSaved] = useState(null), [form, setForm] = useState(null), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState({ forms: [], subjects: [], enabled: true });
  const open = f => { const x = { ...NEW, ...f, active: !!f.active }; setSaved(x); setForm(x); };
  useEffect(() => {
    setFailed(''); setForm(null);
    api.get('/forms').then(r => {
      const list = Array.isArray(r.data) ? r.data : [], found = isNew ? NEW : list.find(f => String(f.id) === formId);
      setCtx(c => ({ ...c, forms: list }));
      if (found) open(found); else setFailed('Formulaire introuvable');
    }).catch(err => setFailed(err.response?.data?.error || 'Erreur'));
  }, [formId, isNew]);
  useEffect(() => {
    api.get('/config').then(r => setCtx(c => ({ ...c, enabled: !!r.data?.intakeFormEnabled, subjects: Array.isArray(r.data?.ticketSubjects) ? r.data.ticketSubjects : [] }))).catch(() => {});
  }, []);
  const dirty = !!form && JSON.stringify(bodyOf(form)) !== JSON.stringify(bodyOf(saved));
  useLeaveGuard(dirty);
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!form) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const problems = problemsOf(form.fields);
  const act = async (fn, ok, then) => { setBusy(true); try { const r = await fn(); toast.success(ok); then(r.data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const save = () => act(() => (isNew ? api.post('/forms', bodyOf(form)) : api.patch(`/forms/${form.id}`, bodyOf(form))), isNew ? 'Formulaire créé !' : 'Formulaire mis à jour !', f => { open(f); if (isNew) navigate(`${LIST}/${f.id}`, { replace: true }); });
  const copy = () => act(() => api.post(`/forms/${form.id}/copy`), 'Formulaire copié : la copie est inactive', f => navigate(`${LIST}/${f.id}`));
  const remove = async () => await ask(form.usedBy.length ? `Supprimer le formulaire « ${saved.name} » ? ${form.usedBy.length} bouton(s) de panel ne poseront plus de question.` : `Supprimer le formulaire « ${saved.name} » ?`)
    && act(() => api.delete(`/forms/${form.id}`), 'Formulaire supprimé', () => { setForm(saved); navigate(LIST); });
  const unknown = form.subject && !ctx.subjects.includes(form.subject);
  return (
    <EditorPage list={LIST} listLabel="Formulaires" title={form.name || 'Nouveau formulaire'} dirty={dirty} badge={!isNew && <StateBadge on={saved.active} yes="Actif" no="Inactif" />} preview={<Trial form={form} />}
      actions={<>
        {!isNew && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        {!isNew && <button type="button" onClick={copy} disabled={busy || dirty} className={SECONDARY}><Copy size={12} aria-hidden="true" />Copier</button>}
        <button type="button" onClick={save} disabled={busy || !form.name.trim() || problems.length > 0 || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le formulaire' : 'Enregistrer'}</button>
      </>}>
      <section className={`${CARD} space-y-3`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom du formulaire</span><input value={form.name} onChange={e => set({ name: e.target.value })} maxLength={100} placeholder="Signaler un problème" className={BOX} /></label>
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Sujet associé</span>
            <select value={form.subject || ''} onChange={e => set({ subject: e.target.value || null })} className={BOX}>
              <option value="">Tous les sujets sans formulaire</option>
              {unknown && <option value={form.subject}>{`${form.subject} (n'existe plus)`}</option>}
              {ctx.subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" checked={form.active} onChange={e => set({ active: e.target.checked })} className="accent-primary" />Formulaire actif</label>
      </section>
      <section className={`${CARD} space-y-3`}>
        <div>
          <h2 className="text-sm font-semibold text-ink-1">{`Questions (${form.fields.length}/${DISCORD_MAX})`}</h2>
          <p className="text-xs text-ink-3 mt-0.5">Une fenêtre Discord contient 5 champs au plus, sur une seule étape et sans condition. Pour un formulaire plus riche, sur le site, crée un service du catalogue.</p>
        </div>
        <FormFields fields={form.fields} onChange={fields => set({ fields })} max={DISCORD_MAX} discord />
        {problems.length > 0 && <ul role="alert" className="text-xs text-amber-400 space-y-0.5">{problems.map(p => <li key={p}>{p}</li>)}</ul>}
      </section>
      {!isNew && <UsedBy form={form} others={ctx.forms.filter(f => f.id !== form.id)} enabled={ctx.enabled} />}
    </EditorPage>
  );
}
