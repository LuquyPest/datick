import React, { useEffect, useState } from 'react';
import { Loader2, Merge, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import TagPill, { ColorChoice } from '../components/TagPill';
import useEditor from '../hooks/useEditor';
import { confirmToast } from '../utils/confirmToast';

// Réglages → Tags → one of them (v16.5): its name and colour, what uses it, and putting it into another
const LIST = '/reglages/tags', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3', TITLE = 'text-sm font-semibold text-ink-1';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const bodyOf = t => ({ name: t.name.trim(), color: t.color });
const USES = [['rules', 'Règles', r => `/reglages/regles/${r.id}`], ['macros', 'Macros', null], ['teams', 'Équipes', () => '/reglages/equipe'], ['addresses', 'Adresses e-mail', () => '/reglages/integrations?etape=adresses'], ['groups', 'Groupes d\'accès', () => '/reglages/roles']];

function Used({ tag }) {
  const u = tag.usage || {}, some = USES.some(([k]) => u[k]?.length) || u.views > 0;
  return (
    <div className="space-y-3">
      <div className={CARD}>
        <TagPill name={tag.name} color={tag.color} />
        <p className="text-sm text-ink-1"><Link to={`/tickets?tag=${tag.id}`} className="text-primary-light underline">{`${tag.tickets} ticket(s)`}</Link>{tag.tickets > 0 && <> · <span className="text-ink-3">{`${tag.open} ouvert(s)`}</span></>}</p>
      </div>
      <div className={CARD}>
        <h3 className={TITLE}>Utilisé par</h3>
        {!some && <p className="text-sm text-ink-3">Rien d'autre ne se sert de ce tag.</p>}
        {USES.filter(([k]) => u[k]?.length).map(([k, label, to]) => (
          <div key={k} className="text-sm"><p className="text-xs text-ink-3">{label}</p><ul>{u[k].map(x => <li key={x.id}>{to ? <Link to={to(x)} translate="no" className="text-primary-light hover:underline wrap-anywhere">{x.name}</Link> : <span translate="no" className="text-ink-1 wrap-anywhere">{x.name}</span>}</li>)}</ul></div>
        ))}
        {u.views > 0 && <p className="text-sm text-ink-2">{`${u.views} vue(s) enregistrée(s)`}</p>}
        {u.groups?.length > 0 && <p className="text-xs text-ink-3">Seuls ces groupes voient les tickets qui portent ce tag.</p>}
      </div>
    </div>
  );
}

function MergeBox({ tag, dirty, onMerged }) {
  const [tags, setTags] = useState([]), [into, setInto] = useState(''), [plan, setPlan] = useState(null), [refused, setRefused] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/tags').then(r => setTags((Array.isArray(r.data) ? r.data : []).filter(t => t.id !== tag.id))).catch(() => {}); }, [tag.id]);
  useEffect(() => {
    setPlan(null); setRefused('');
    if (!into) return undefined;
    let live = true;
    api.get(`/tags/${tag.id}/merge`, { params: { into } }).then(r => { if (live) setPlan(r.data); }).catch(err => { if (live) setRefused(err.response?.data?.error || 'Erreur'); });
    return () => { live = false; };
  }, [into, tag.id]);
  if (!tags.length) return null;
  const more = plan ? [[plan.rules, `${plan.rules} règle(s)`], [plan.macros, `${plan.macros} macro(s)`], [plan.teams, `${plan.teams} équipe(s)`], [plan.addresses, `${plan.addresses} adresse(s) e-mail`], [plan.views, `${plan.views} vue(s) enregistrée(s)`]].filter(([n]) => n).map(x => x[1]) : [];
  const merge = async () => {
    if (!await confirmToast(`Fusionner « ${plan.from.name} » dans « ${plan.into.name} » ? ${plan.tickets} ticket(s) changent de tag, et « ${plan.from.name} » disparaît. Cette fusion ne s'annule pas.`)) return;
    setBusy(true);
    try { const r = await api.post(`/tags/${tag.id}/merge`, { into: Number(into) }); toast.success(`Tags fusionnés : ${r.data.tickets} ticket(s)`); onMerged(r.data.into.id); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  return (
    <section className={CARD}>
      <h2 className={TITLE}>Fusionner avec un autre tag</h2>
      <p className="text-xs text-ink-3">Deux tags disent la même chose ? Les tickets de celui-ci prennent l'autre, et celui-ci disparaît.</p>
      <label className="block space-y-1 max-w-sm"><span className="block text-xs text-ink-3">Tag à garder</span><select value={into} onChange={e => setInto(e.target.value)} className={BOX}><option value="">Choisir…</option>{tags.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      {refused && <p role="alert" className="text-sm text-amber-400">{refused}</p>}
      {plan && (
        <div role="status" className="space-y-1.5 text-sm text-ink-1">
          <p className="flex flex-wrap items-center gap-2"><TagPill {...plan.from} /><span aria-hidden="true">→</span><TagPill {...plan.into} /></p>
          <p>{`${plan.tickets} ticket(s) touché(s)`}{plan.both > 0 && <span className="text-ink-3">{`, dont ${plan.both} qui ont déjà les deux`}</span>}</p>
          {more.length > 0 && <p className="text-xs text-ink-3"><span>Suivent aussi :</span> {more.map((l, i) => <React.Fragment key={l}>{i > 0 && ', '}<span>{l}</span></React.Fragment>)}</p>}
        </div>
      )}
      <button type="button" onClick={merge} disabled={!plan || busy || dirty} className={SECONDARY}>{busy ? <Loader2 size={12} className="animate-spin" /> : <Merge size={12} aria-hidden="true" />}Fusionner</button>
      {dirty && plan && <p className="text-xs text-ink-3">Enregistre d'abord tes modifications.</p>}
    </section>
  );
}

export default function TagPage() {
  const { tagId } = useParams(), navigate = useNavigate();
  const read = () => api.get(`/tags/${tagId}/usage`).then(r => r.data);
  const { saved, form, failed, busy, dirty, open, act, set } = useEditor({ id: tagId, empty: {}, bodyOf, missing: 'Tag introuvable', read });
  if (failed) return <div className="p-6 space-y-2"><p role="alert" className="text-sm text-ink-3">{failed}</p><Link to={LIST} className="text-xs text-primary-light underline">Retour aux tags</Link></div>;
  if (!form) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const save = () => act(() => api.patch(`/tags/${form.id}`, bodyOf(form)), 'Tag mis à jour', () => open({ ...form, ...bodyOf(form) }));
  const remove = async () => {
    if (!await confirmToast(saved.tickets ? `Supprimer le tag « ${saved.name} » ? ${saved.tickets} ticket(s) le perdent.` : `Supprimer le tag « ${saved.name} » ?`)) return;
    act(() => api.delete(`/tags/${form.id}`), 'Tag supprimé', () => { open(saved); navigate(LIST); });
  };
  return (
    <EditorPage list={LIST} listLabel="Tags" title={form.name || saved.name} dirty={dirty} previewLabel="Tickets et usages" preview={<Used tag={{ ...saved, ...form }} />}
      actions={<>
        <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>
        <button type="button" onClick={save} disabled={busy || !dirty || !form.name.trim()} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer</button>
      </>}>
      <section className={CARD}>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom</span><input value={form.name} onChange={e => set({ name: e.target.value })} maxLength={50} className={BOX} /></label>
        <div className="space-y-1.5"><p className="text-xs text-ink-3">Couleur</p><ColorChoice value={form.color} onChange={color => set({ color })} /></div>
      </section>
      <MergeBox key={saved.id} tag={saved} dirty={dirty} onMerged={id => { open(saved); navigate(`${LIST}/${id}`, { replace: true }); }} />
    </EditorPage>
  );
}
