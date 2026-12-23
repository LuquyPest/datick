import React, { useEffect, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api';
import AccessPicker from '../components/AccessPicker';
import EditorPage, { StateBadge } from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { FIELD_TYPES, FieldInput, HAS_CHOICES } from '../components/TicketField';
import useEditor from '../hooks/useEditor';
import { ask } from '../utils/ask';

// Réglages → Champs personnalisés → one field (v16.4), with what the staff and the requester will see
const LIST = '/reglages/champs', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const EMPTY = { label: '', type: 'text', choices: [], subject: null, required: false, active: true, var_name: '', view_access: 'all', view_grade_ids: [], edit_access: 'all', edit_grade_ids: [] };
const choices = f => [...new Set((f.choices || []).map(c => c.trim()).filter(Boolean))];
const bodyOf = f => ({ label: f.label.trim(), type: f.type, ...(HAS_CHOICES.includes(f.type) ? { choices: choices(f) } : {}), subject: f.subject?.trim() || null, required: !!f.required && f.type !== 'checkbox', active: !!f.active, var_name: f.var_name?.trim() || '',
  view_access: f.view_access, view_grade_ids: f.view_grade_ids, edit_access: f.edit_access, edit_grade_ids: f.edit_grade_ids });
// What would be refused, said before saving
const problemsOf = f => [
  ...(HAS_CHOICES.includes(f.type) && choices(f).length < 2 ? ['Il faut au moins deux choix.'] : []),
  ...(f.type === 'multi' && choices(f).some(c => c.includes(',')) ? ['Dans une liste à choix multiple, un choix ne contient pas de virgule.'] : []),
  ...([[f.view_access, f.view_grade_ids], [f.edit_access, f.edit_grade_ids]].some(([m, ids]) => m === 'grades' && !ids.length) ? ['Choisis au moins un grade.'] : []),
];

function Preview({ form }) {
  const [value, setValue] = useState('');
  const field = { ...form, label: form.label || '…', choices: choices(form) };
  useEffect(() => { setValue(''); }, [form.type]);
  return (
    <div className="space-y-3">
      <section className={`${CARD} space-y-1.5`}>
        <h3 className="text-xs font-medium text-ink-3">Sur la fiche du ticket</h3>
        <p className="text-xs text-ink-3" translate="no">{field.label}</p>
        <FieldInput field={field} value={value} onChange={setValue} className={`${BOX} text-xs!`} />
      </section>
      <section className={`${CARD} space-y-1.5`}>
        <h3 className="text-xs font-medium text-ink-3">Pour le demandeur, à l'ouverture</h3>
        <p className="text-sm font-medium text-ink-1"><span translate="no">{field.label}</span>{(!form.required || form.type === 'checkbox') && <span className="font-normal text-ink-3"> (facultatif)</span>}</p>
        <FieldInput field={field} value={value} onChange={setValue} className={BOX} />
        <p className="text-xs text-ink-3">Sur Discord, la question est posée en message privé ; les choix y sont numérotés.</p>
      </section>
    </div>
  );
}

export default function FieldPage() {
  const { fieldId } = useParams(), navigate = useNavigate();
  const [subjects, setSubjects] = useState([]), [grades, setGrades] = useState([]);
  useEffect(() => {
    api.get('/config').then(r => setSubjects(Array.isArray(r.data?.ticketSubjects) ? r.data.ticketSubjects : [])).catch(() => {});
    api.get('/grades').then(r => setGrades(r.data || [])).catch(() => {});
  }, []);
  const { isNew, saved, form, failed, busy, dirty, open, act, set } = useEditor({ id: fieldId, empty: EMPTY, bodyOf, missing: 'Champ introuvable', read: () => api.get('/fields', { params: { counts: 1 } }).then(r => r.data.find(f => String(f.id) === fieldId)) });
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!form) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const locked = !isNew && form.editable === false, problems = problemsOf(form), filled = saved.tickets || 0;
  const lost = filled > 0 && (form.type !== saved.type || saved.choices.some(c => !choices(form).includes(c)));
  const save = () => act(() => (isNew ? api.post('/fields', { ...bodyOf(form), position: 1000 }) : api.patch(`/fields/${form.id}`, bodyOf(form))), isNew ? 'Champ créé' : 'Champ enregistré', f => { open({ ...saved, ...f }); if (isNew) navigate(`${LIST}/${f.id}`, { replace: true }); });
  const remove = async () => await ask(filled ? `Supprimer le champ « ${saved.label} » et sa valeur sur ${filled} ticket(s) ?` : `Supprimer le champ « ${saved.label} » ?`)
    && act(() => api.delete(`/fields/${form.id}`), 'Champ supprimé', () => { open(saved); navigate(LIST); });
  return (
    <EditorPage list={LIST} listLabel="Champs personnalisés" title={form.label || 'Nouveau champ'} dirty={dirty} badge={!isNew && <StateBadge on={saved.active} yes="Actif" no="Inactif" />} preview={<Preview form={form} />}
      actions={!locked && <>
        {!isNew && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        <button type="button" onClick={save} disabled={busy || !form.label.trim() || problems.length > 0 || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le champ' : 'Enregistrer'}</button>
      </>}>
      {locked && <p className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-4 py-3 text-sm text-ink-2">Tes grades ne permettent pas de modifier ce champ.</p>}
      <fieldset disabled={locked} className="space-y-4 min-w-0">
        <section className={`${CARD} space-y-3`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1"><span className="block text-xs text-ink-3">Libellé</span><input value={form.label} onChange={e => set({ label: e.target.value })} maxLength={80} placeholder="N° de commande" className={BOX} /></label>
            <label className="block space-y-1"><span className="block text-xs text-ink-3">Type</span><select value={form.type} onChange={e => set({ type: e.target.value })} className={BOX}>{FIELD_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          </div>
          {HAS_CHOICES.includes(form.type) && <label className="block space-y-1"><span className="block text-xs text-ink-3">Choix (un par ligne)</span><textarea value={(form.choices || []).join('\n')} onChange={e => set({ choices: e.target.value.split('\n') })} rows={Math.min(12, Math.max(3, (form.choices || []).length + 1))} placeholder={'Paris\nLyon'} className={BOX} /></label>}
          {lost && <p role="status" className="text-xs text-amber-400">{`${filled} ticket(s) ont déjà une valeur : elle y reste telle quelle, même si elle n'est plus proposée.`}</p>}
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Sujet concerné</span>
            <input list="champ-sujets" value={form.subject || ''} onChange={e => set({ subject: e.target.value })} maxLength={100} placeholder="Vide = tous les sujets" className={BOX} />
            <datalist id="champ-sujets">{subjects.map(s => <option key={s} value={s} />)}</datalist>
          </label>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-2">
            {form.type !== 'checkbox' && <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!form.required} onChange={e => set({ required: e.target.checked })} className="accent-primary" />Obligatoire à l'ouverture</label>}
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!form.active} onChange={e => set({ active: e.target.checked })} className="accent-primary" />Champ actif</label>
          </div>
          {problems.length > 0 && <ul role="alert" className="text-xs text-amber-400 space-y-0.5">{problems.map(p => <li key={p}>{p}</li>)}</ul>}
        </section>
        <section className={`${CARD} space-y-3`}>
          <h2 className="text-sm font-semibold text-ink-1">Qui le voit, qui le modifie</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <AccessPicker legend="Qui voit ce champ" mode={form.view_access} gradeIds={form.view_grade_ids} grades={grades} onChange={v => set({ view_access: v.mode, view_grade_ids: v.gradeIds })} />
            <AccessPicker legend="Qui peut le modifier (parmi ceux qui le voient)" mode={form.edit_access} gradeIds={form.edit_grade_ids} grades={grades} onChange={v => set({ edit_access: v.mode, edit_grade_ids: v.gradeIds })} />
          </div>
          <p className="text-xs text-ink-3">Les grades choisis et les grades au-dessus d'eux, comme pour la visibilité des tickets. Les fondateurs voient et modifient tout. Un champ masqué n'apparaît pas pour les autres : fiche du ticket, filtres, recherche, modèles de réponse, fiche contact et API.</p>
        </section>
        <section className={`${CARD} space-y-1`}>
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom dans les modèles de réponse</span><input value={form.var_name || ''} onChange={e => set({ var_name: e.target.value })} maxLength={40} placeholder={saved.variable || 'automatique'} translate="no" className={BOX} /></label>
          <p className="text-xs text-ink-3"><span>Lettres minuscules, chiffres et _ ; vide, il vient du libellé.</span>{saved.variable && <>{' '}<span>À écrire dans un modèle :</span> <code translate="no" className="px-1 rounded bg-overlay/6 text-primary-light">{`{{${saved.variable}}}`}</code></>}</p>
        </section>
      </fieldset>
    </EditorPage>
  );
}
