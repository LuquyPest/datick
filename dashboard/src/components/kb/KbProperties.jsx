import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { INPUT } from '../ObjectPicker';
import { Property } from '../RecordPage';
import { fmtDate } from '../../utils/format';
import { LANG_CODES, LANG_LABELS, VISIBILITY, day, stateName } from './kbShared';

// The properties of an article (v15.5), beside its text when it is read and when it is written.
//   live: each choice is saved on its own (the article is read); otherwise the page keeps them until « Enregistrer »
//   onChange(patch): never a visibility without its target when « live »
const Line = ({ label, children, hint }) => (
  <label className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-2 text-xs"><span className="text-ink-3">{label}</span>{children}{hint && <span className="col-span-2 text-[11px] text-ink-3">{hint}</span>}</label>
);
// Typed: saved when it is left (live), or as it is typed
function Typed({ value, live, onChange, ...input }) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => { setText(value ?? ''); }, [value]);
  const done = () => { if (live && String(text) !== String(value ?? '')) onChange(text); };
  return <input value={live ? text : value ?? ''} onChange={e => (live ? setText(e.target.value) : onChange(e.target.value))} onBlur={done} onKeyDown={e => { if (live && e.key === 'Enter') e.currentTarget.blur(); }} className={INPUT} {...input} />;
}

export default function KbProperties({ entry, form, onChange, live = false, canManage, choices, categories, originals, submits = false }) {
  const [vis, setVis] = useState(null); // chosen, its target not yet
  useEffect(() => { setVis(null); }, [form.visibility]);
  const visibility = vis || form.visibility;
  const target = { organization: 'organization_id', team: 'team_id', grades: 'view_grade_ids' };
  const has = v => !target[v] || (v === 'grades' ? form.view_grade_ids?.length : form[target[v]]);
  const pickVisibility = v => (live && !has(v) ? setVis(v) : onChange({ visibility: v }));
  const pickTarget = patch => onChange(vis ? { visibility: vis, ...patch } : patch);
  const grades = (form.view_grade_ids || []).map(Number);

  if (!canManage) return (
    <>
      <Property label="État">{stateName(entry)}</Property>
      <Property label="Catégorie"><span translate="no">{entry.category || '—'}</span></Property>
      <Property label="Visible par" value={entry.visibility} options={VISIBILITY} />
      <Property label="Langue">{LANG_LABELS[entry.lang] || '—'}</Property>
      <Property label="Responsable"><span translate="no">{entry.owner_tag || '—'}</span></Property>
      <Facts entry={entry} />
    </>
  );
  return (
    <>
      <Property label="État" value={form.status} onChange={v => onChange({ status: v })} options={[{ value: 'published', label: submits && entry?.status !== 'published' ? 'Soumettre pour validation' : 'Publié' }, { value: 'draft', label: 'Brouillon' }, ...(entry?.status === 'review' ? [{ value: 'review', label: 'En relecture' }] : [])]} />
      <Line label="Catégorie"><Typed live={live} value={form.category} onChange={v => onChange({ category: v })} maxLength={255} list="kb-categories" placeholder="Compte, Facturation…" /></Line>
      <datalist id="kb-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
      <Property label="Visible par" value={visibility} options={VISIBILITY} onChange={pickVisibility} />
      {visibility === 'organization' && (
        <select value={vis ? '' : form.organization_id || ''} onChange={e => e.target.value && pickTarget({ organization_id: Number(e.target.value) })} aria-label="Organisation qui voit l'article" className={INPUT}>
          <option value="">Choisir l'organisation…</option>{choices.orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}
      {visibility === 'team' && (
        <select value={vis ? '' : form.team_id || ''} onChange={e => e.target.value && pickTarget({ team_id: Number(e.target.value) })} aria-label="Équipe qui voit l'article" className={INPUT}>
          <option value="">Choisir l'équipe…</option>{choices.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}
      {visibility === 'grades' && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Grades qui voient l'article">
          {choices.grades.map(g => {
            const on = grades.includes(g.id), next = on ? grades.filter(x => x !== g.id) : [...grades, g.id];
            return <button key={g.id} type="button" aria-pressed={on} disabled={live && on && next.length === 0} onClick={() => pickTarget({ view_grade_ids: next })} translate="no"
              className={`px-2 py-1 rounded-lg text-xs border ${on ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{g.name}</button>;
          })}
          <p className="w-full text-[11px] text-ink-3">Les grades choisis et ceux au-dessus d'eux, comme la visibilité des tickets.</p>
        </div>
      )}
      <Property label="Langue" value={form.lang || ''} onChange={v => onChange({ lang: v || null })} options={[{ value: '', label: '—' }, ...LANG_CODES.map(l => ({ value: l, label: LANG_LABELS[l] }))]} />
      {originals.length > 0 && <Property label="Traduction de" value={form.translation_of || ''} onChange={v => onChange({ translation_of: v ? Number(v) : null })} options={[{ value: '', label: '— (article original)' }, ...originals.map(o => ({ value: o.id, label: o.question }))]} />}
      <Line label="Mots-clés"><Typed live={live} value={form.keywords} onChange={v => onChange({ keywords: v })} maxLength={500} placeholder="mot de passe, mdp, connexion" /></Line>
      <div className="border-t border-overlay/6 pt-3 space-y-3">
        <Property label="Responsable" value={form.owner_id || ''} onChange={v => onChange({ owner_id: v || null })} options={[{ value: '', label: '—' }, ...choices.staff.map(u => ({ value: u.user_id, label: u.username })), ...(form.owner_id && !choices.staff.some(u => String(u.user_id) === String(form.owner_id)) ? [{ value: form.owner_id, label: entry?.owner_tag || String(form.owner_id) }] : [])]} />
        <Line label="À relire le"><Typed live={live} type="date" value={day(form.review_at)} onChange={v => onChange({ review_at: v || null })} /></Line>
        <Line label="Relire tous les (jours)" hint="Le responsable est prévenu le jour de la relecture ; « Marquer comme relu » fixe la suivante selon ce rythme."><Typed live={live} type="number" min={7} max={730} value={form.review_every_days} onChange={v => onChange({ review_every_days: v ? Number(v) : null })} placeholder="180" /></Line>
        <Line label="Expire le"><Typed live={live} type="date" value={day(form.expires_at)} onChange={v => onChange({ expires_at: v || null })} /></Line>
      </div>
      {live && entry && <Facts entry={entry} />}
    </>
  );
}

function Facts({ entry: e }) {
  const votes = (e.helpful_yes || 0) + (e.helpful_no || 0);
  return (
    <div className="border-t border-overlay/6 pt-2">
      <Property label="Auteur"><span translate="no">{e.created_by_tag || '—'}</span></Property>
      {e.created_at && <Property label="Créé">{fmtDate(e.created_at)}</Property>}
      {e.updated_at && <Property label="Mis à jour">{fmtDate(e.updated_at)}</Property>}
      {e.approved_by_tag && <Property label="Validé par"><span translate="no">{e.approved_by_tag}</span></Property>}
      {e.reviewed_at && <Property label="Relu">{`${fmtDate(e.reviewed_at)} · ${e.reviewed_by_tag || '—'}`}</Property>}
      <Property label="Lectures">{`${e.view_count || 0}, dont ${e.reads || 0} en 30 jours`}</Property>
      <Property label="Utile">{votes ? `${Math.round((e.helpful_yes / votes) * 100)} % (${votes} avis)` : '—'}</Property>
      <Property label="Proposé en MP">{`${e.shown_count || 0} fois, ${e.solved_count || 0} question(s) résolue(s)`}</Property>
      {e.source_ticket_id && <Property label="Écrit depuis"><Link to={`/tickets/${e.source_ticket_id}`} className="text-primary-light hover:underline">{`Ticket #${e.source_ticket_id}`}</Link></Property>}
    </div>
  );
}
