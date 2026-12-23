import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, CheckCircle2, Download, ExternalLink, Loader2, Pencil, Power, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import ArticleContent from '../../components/kb/ArticleContent';
import KbProperties from '../../components/kb/KbProperties';
import VersionDiff from '../../components/kb/VersionDiff';
import { INPUT } from '../../components/ObjectPicker';
import RecordPage, { ActivityTab, PRIMARY, SECONDARY } from '../../components/RecordPage';
import { DueBadge, LANG_CODES, LANG_LABELS, StateBadge, VisibilityBadge, askReject, categoriesOf, failed, isDue, savedToast, stateOf, updatedAt, useKbChoices } from '../../components/kb/kbShared';
import { hasDraft } from '../../hooks/useDraft';
import { confirmToast } from '../../utils/confirmToast';
import { fmtDate } from '../../utils/format';

// An article read (v15.5): its text as the readers see it first, then its versions compared, what readers
// said, its translations and its journal. Writing has its own page (KbEditor.jsx).
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4 sm:p-5';
const Wait = () => <Loader2 size={16} className="animate-spin text-ink-4" />;
const fieldsOf = (a, b) => [{ label: 'Titre', before: a.question, after: b.question }, { label: 'Texte', before: a.answer, after: b.answer }, { label: 'Catégorie', before: a.category || '', after: b.category || '' }];

function Pending({ entry, canApprove, onApprove, onReject }) {
  const p = entry.pending_changes;
  const fields = useMemo(() => fieldsOf(entry, { ...entry, ...p }), [entry, p]);
  const others = ['visibility', 'keywords', 'lang', 'active', 'organization_id', 'team_id', 'view_grade_ids', 'translation_of'].filter(k => p?.[k] !== undefined).map(k => ({ visibility: 'Visible par', keywords: 'Mots-clés', lang: 'Langue', active: 'Activé ou non', organization_id: 'Organisation', team_id: 'Équipe', view_grade_ids: 'Grades', translation_of: 'Traduction de' }[k]));
  const text = ['question', 'answer', 'category'].some(k => p?.[k] !== undefined);
  return (
    <section aria-label="À valider" className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-48"><h2 className="text-sm font-semibold text-ink-1">{p ? `Modification proposée par ${p.by || '—'}` : `Nouvel article de ${entry.submitted_by_tag || entry.created_by_tag || '—'}`}</h2>
          <p className="text-xs text-ink-3">{p ? 'Les lecteurs voient encore le texte publié.' : 'Les lecteurs ne le voient pas encore.'}</p></div>
        {canApprove && <><button type="button" onClick={onApprove} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-600"><CheckCircle2 size={13} aria-hidden="true" />Valider</button>
          <button type="button" onClick={onReject} className="px-3 py-2 rounded-lg text-xs border border-red-500/30 text-red-300 hover:bg-red-500/10">Refuser</button></>}
      </div>
      {text && <VersionDiff fields={fields} before="Publié" after="Proposé" />}
      {others.length > 0 && <p className="text-xs text-ink-2"><span>Change aussi :</span> {others.map((o, i) => <React.Fragment key={o}>{i > 0 && ', '}<span>{o}</span></React.Fragment>)}</p>}
    </section>
  );
}

// The rows hold the text replaced by each change, dated when it was replaced: a version was written when
// the one before it was replaced (or with the article)
function Versions({ entry, canManage, onRestored }) {
  const [list, setList] = useState(null);
  const [pair, setPair] = useState(['0', 'now']);
  const key = `${entry.id}:${entry.updated_at}`;
  useEffect(() => { api.get(`/faq/${entry.id}/revisions`).then(r => { setList(Array.isArray(r.data) ? r.data : []); setPair(['0', 'now']); }).catch(() => setList(false)); }, [entry.id, key]);
  if (list === null) return <Wait />;
  if (!list) return <p className="text-sm text-ink-3">Indisponible.</p>;
  if (!list.length) return <p className="text-sm text-ink-3">Une seule version : le texte n'a pas changé depuis sa création.</p>;
  const written = i => list[i + 1]?.created_at || (list.length < 50 ? entry.created_at : null);
  const versions = [{ id: 'now', name: `Version actuelle · ${fmtDate(list[0].created_at)}`, ...entry, id2: null }, ...list.map((v, i) => ({ ...v, id: String(i), id2: v.id, name: `Version ${list.length - i} · ${fmtDate(written(i))}` }))];
  const [a, b] = pair.map(id => versions.find(v => v.id === id) || versions[0]);
  const restore = async () => {
    if (!await confirmToast('Revenir à cette version ? Le texte actuel reste dans les versions.')) return;
    try { await api.post(`/faq/${entry.id}/revisions/${a.id2}/restore`); toast.success('Version rétablie'); onRestored(); } catch (err) { failed(err); }
  };
  const pick = (i, label) => <label className="flex-1 min-w-52 text-xs text-ink-3 space-y-1"><span>{label}</span><select value={pair[i]} onChange={e => setPair(p => p.map((x, j) => (j === i ? e.target.value : x)))} className={INPUT}>{versions.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">{pick(0, 'Comparer')}{pick(1, 'avec')}
        {canManage && a.id2 && <button type="button" onClick={restore} className={SECONDARY}>Revenir à la première</button>}</div>
      <VersionDiff fields={fieldsOf(a, b)} before={a.name} after={b.name} />
    </div>
  );
}

function Feedback({ entry }) {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(`/faq/${entry.id}/feedback`).then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList(false)); }, [entry.id]);
  if (list === null) return <Wait />;
  if (!list) return <p className="text-sm text-ink-3">Indisponible.</p>;
  return (
    <section className={CARD}>
      <p className="text-sm text-ink-2">{`${entry.helpful_yes || 0} utile(s), ${entry.helpful_no || 0} pas utile(s)`}</p>
      {list.length === 0 ? <p className="mt-2 text-sm text-ink-3">Aucun commentaire.</p> : <ul className="mt-2 divide-y divide-overlay/5">{list.map(f => <li key={f.id} className="py-2.5 text-sm text-ink-1"><p translate="no" className="whitespace-pre-wrap wrap-anywhere">{f.comment}</p><p className="text-xs text-ink-3"><span>{f.helpful ? 'Utile' : 'Pas utile'}</span> · <time>{fmtDate(f.created_at)}</time></p></li>)}</ul>}
    </section>
  );
}

function Translations({ entry, entries, canManage }) {
  const root = entries.find(e => e.id === (entry.translation_of || entry.id)) || entry;
  const group = entries.filter(e => e.id === root.id || e.translation_of === root.id);
  const missing = LANG_CODES.filter(l => !group.some(e => e.lang === l));
  return (
    <section className={CARD}>
      <ul className="divide-y divide-overlay/5">{group.map(e => (
        <li key={e.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
          <span className="w-28 text-xs text-ink-3">{LANG_LABELS[e.lang] || 'Langue non précisée'}</span>
          {e.id === entry.id ? <span aria-current="page" translate="no" className="min-w-0 flex-1 font-medium text-ink-1">{e.question}</span> : <Link to={`/faq/${e.id}`} translate="no" className="min-w-0 flex-1 text-primary-light hover:underline">{e.question}</Link>}
          {e.id === root.id ? <span className="text-xs text-ink-3">Original</span> : Date.parse(updatedAt(e)) < Date.parse(updatedAt(root)) && <span className="text-xs text-amber-300">L'original a changé depuis</span>}
          <StateBadge entry={e} />
        </li>
      ))}</ul>
      {canManage && missing.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs"><span className="text-ink-3">Écrire la traduction :</span>{missing.map(l => <Link key={l} to={`/faq/nouveau?traduction_de=${root.id}&langue=${l}`} className={SECONDARY}>{LANG_LABELS[l]}</Link>)}</div>}
    </section>
  );
}

export default function KbArticle({ kb: { data, reload, canManage, user }, id }) {
  const navigate = useNavigate();
  const choices = useKbChoices(canManage);
  const entry = data.entries.find(e => e.id === id);
  if (!entry) return <div className="p-6 space-y-2"><h1 className="text-lg font-bold text-ink-1">Article introuvable</h1><p className="text-sm text-ink-3">Il a été supprimé, ou il est réservé à d'autres personnes.</p><Link to="/faq" className="text-sm text-primary-light hover:underline">Base de connaissances</Link></div>;
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); await reload(); return true; } catch (err) { return failed(err); } };
  const patch = async body => { try { const { data: saved } = await api.patch(`/faq/${id}`, body); savedToast(saved, entry); await reload(); return true; } catch (err) { return failed(err); } };
  const reject = async () => { const comment = await askReject(); if (comment) act(() => api.post(`/faq/${id}/reject`, { comment }), 'Renvoyé à son auteur'); };
  const remove = async () => { if (!await confirmToast(`Supprimer « ${entry.question} » ?`)) return; try { await api.delete(`/faq/${id}`); toast.success('Article supprimé'); await reload(); navigate('/faq'); } catch (err) { failed(err); } };
  const online = data.kbPublic && entry.visibility === 'public' && stateOf(entry) === 'published';
  const waiting = entry.status === 'review' || entry.pending_changes;
  const tabs = [
    { id: 'article', label: 'Article', content: <>
      {waiting && <Pending entry={entry} canApprove={data.canApprove} onApprove={() => act(() => api.post(`/faq/${id}/approve`), 'Validé')} onReject={reject} />}
      {entry.review_comment && <p className="text-sm text-red-200 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3"><span>Refusé :</span> <span translate="no">{entry.review_comment}</span></p>}
      {canManage && hasDraft(`kb:${user?.guildId || ''}:${id}:`) && <p className="text-sm text-ink-2 bg-primary/8 border border-primary/25 rounded-xl px-4 py-3">Tu as un texte non enregistré sur cet article. <Link to={`/faq/${id}/modifier`} className="text-primary-light underline">Le reprendre</Link></p>}
      <article className={CARD}><ArticleContent text={entry.answer} /></article>
    </> },
    { id: 'versions', label: 'Versions', content: <Versions entry={entry} canManage={canManage} onRestored={reload} /> },
    { id: 'avis', label: 'Avis', count: (entry.helpful_yes || 0) + (entry.helpful_no || 0), content: <Feedback entry={entry} /> },
    { id: 'traductions', label: 'Traductions', content: <Translations entry={entry} entries={data.entries} canManage={canManage} /> },
    { id: 'activite', label: 'Activité', content: <ActivityTab url={`/faq/${id}/activity`} /> },
  ];
  return (
    <RecordPage key={id} list="/faq" listLabel="Base de connaissances" icon={BookOpen} title={entry.question} onTitle={canManage ? v => patch({ question: v }) : undefined} tabs={tabs}
      badge={<><StateBadge entry={entry} /><VisibilityBadge entry={entry} /><DueBadge entry={entry} /></>}
      subtitle={updatedAt(entry) ? `Mis à jour le ${fmtDate(updatedAt(entry))}` : null}
      actions={<>
        {isDue(entry) && (canManage || String(entry.owner_id) === String(user?.id)) && <button type="button" onClick={() => act(() => api.post(`/faq/${id}/reviewed`), 'Marqué comme relu')} className={SECONDARY}><CheckCircle2 size={13} aria-hidden="true" />Marquer comme relu</button>}
        {online && <a href={`${data.kbUrl}/${id}`} target="_blank" rel="noreferrer" className={SECONDARY}><ExternalLink size={13} aria-hidden="true" />Page publique</a>}
        <a href={`/api/faq/${id}/markdown`} download aria-label="Markdown : télécharger" title="Télécharger en Markdown" className={SECONDARY}><Download size={13} aria-hidden="true" />Markdown</a>
        {canManage && <>
          <button type="button" onClick={() => patch({ active: !entry.active })} className={SECONDARY}><Power size={13} aria-hidden="true" />{entry.active ? 'Désactiver' : 'Activer'}</button>
          <button type="button" onClick={remove} className={SECONDARY}><Trash2 size={13} aria-hidden="true" />Supprimer</button>
          <Link to={`/faq/${id}/modifier`} className={PRIMARY}><Pencil size={13} aria-hidden="true" />Modifier</Link>
        </>}
      </>}
      side={<KbProperties live entry={entry} form={entry} onChange={patch} canManage={canManage} choices={choices} categories={categoriesOf(data.entries)} originals={data.entries.filter(e => !e.translation_of && e.id !== id)} submits={data.approval && !data.canApprove} />} />
  );
}
