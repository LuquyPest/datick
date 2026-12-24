import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CalendarClock, CalendarX, CheckCircle2, Download, ExternalLink, FilePen, FlaskConical, Folder, FolderOpen, Globe, MessageCircle, Plus, SearchX, ShieldCheck, ThumbsDown, Undo2, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DataList, { eachRow } from '../../components/DataList';
import KbTree from '../../components/KbTree';
import KbReaders, { Views } from '../../components/kb/KbReaders';
import { TEMPLATES } from '../../components/kb/articleTemplates';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { DraftBadge, DueBadge, LANG_LABELS, NO_CATEGORY, PendingBadge, SEP, SHORT_VISIBILITY, STATE_OPTIONS, StateBadge, VISIBILITY, VisibilityBadge, askReject, categoriesOf, day, failed, isDue, isExpired, isPoor, problemsOf, publishDraft, stateName, stateOf, updatedAt, useKbChoices, usefulOf, votesOf, waits } from '../../components/kb/kbShared';
import { confirmToast } from '../../utils/confirmToast';
import { translateText } from '../../i18n';
import { fmtDate, fmtDay } from '../../utils/format';

// Base de connaissances (v15.5): the categories and the list of the articles; what waits for someone,
// the tree, the readers and the settings each have their tab. An article opens on its own page.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const inCategory = (e, v) => (v === NO_CATEGORY ? !e.category : e.category === v || (e.category || '').startsWith(v + SEP));

const COLUMNS = [
  { id: 'question', label: 'Article', text: e => e.question, render: e => <span className="inline-flex flex-wrap items-center gap-1.5"><span translate="no">{e.question}</span><PendingBadge entry={e} />{e.draft && <DraftBadge />}<DueBadge entry={e} />{e.problems.length > 0 && <span title={problemsOf(e).map(t => translateText(t)).join('\n')}><AlertTriangle size={13} className="text-red-400" aria-hidden="true" /><span className="sr-only">À corriger</span></span>}</span> },
  { id: 'statut', label: 'Statut', text: stateName, render: e => <StateBadge entry={e} /> },
  { id: 'categorie', label: 'Catégorie', text: e => e.category || '', render: e => e.category && <span translate="no">{e.category}</span> },
  { id: 'visible', label: 'Visible par', text: e => SHORT_VISIBILITY[e.visibility] || '', render: e => <VisibilityBadge entry={e} /> },
  { id: 'auteur', label: 'Auteur', text: e => e.created_by_tag || '', render: e => e.created_by_tag && <span translate="no">{e.created_by_tag}</span> },
  { id: 'maj', label: 'Mise à jour', text: e => (updatedAt(e) ? fmtDate(updatedAt(e)) : ''), sort: e => (updatedAt(e) ? Date.parse(updatedAt(e)) : null) },
  { id: 'vues', label: 'Vues', text: e => String(e.view_count || 0), sort: e => e.view_count || 0 },
  { id: 'lectures', label: 'Lectures en 30 jours', off: true, text: e => String(e.reads), sort: e => e.reads },
  { id: 'relire', label: 'À relire le', text: e => (e.review_at ? fmtDay(day(e.review_at)) : ''), sort: e => (e.review_at ? Date.parse(e.review_at) : null) },
  { id: 'utile', label: 'Utile', off: true, text: e => (usefulOf(e) === null ? '' : `${usefulOf(e)} %`), sort: usefulOf },
  { id: 'responsable', label: 'Responsable', off: true, text: e => e.owner_tag || '', render: e => e.owner_tag && <span translate="no">{e.owner_tag}</span> },
  { id: 'langue', label: 'Langue', off: true, text: e => LANG_LABELS[e.lang] || '' },
  { id: 'cles', label: 'Mots-clés', off: true, text: e => e.keywords || '', render: e => e.keywords && <span translate="no">{e.keywords}</span> },
  { id: 'proposee', label: 'Proposé en MP', off: true, text: e => String(e.shown_count || 0), sort: e => e.shown_count || 0 },
  { id: 'resolues', label: 'Questions résolues', off: true, text: e => String(e.solved_count || 0), sort: e => e.solved_count || 0 },
];
const names = list => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b)).map(v => ({ value: v, label: v }));

// The categories beside the list: the same filter as its chip, always in sight on a wide screen
function CategoryNav({ entries, tree }) {
  const [params, setParams] = useSearchParams();
  const now = params.get('categorie') || '';
  const pick = v => setParams(p => { const n = new URLSearchParams(p); if (v) n.set('categorie', v); else n.delete('categorie'); return n; }, { replace: true });
  const row = (value, label, count, depth, own) => (
    <li key={value || 'all'}>
      <button type="button" aria-current={now === value ? 'true' : undefined} onClick={() => pick(value)} style={{ paddingLeft: `${0.6 + depth * 0.9}rem` }}
        className={`w-full flex items-center gap-1.5 text-left pr-2 py-1.5 rounded-lg text-xs ${now === value ? 'bg-primary/12 text-primary-light font-medium' : 'text-ink-2 hover:bg-overlay/5 hover:text-ink-1'}`}>
        {now === value ? <FolderOpen size={13} aria-hidden="true" className="shrink-0" /> : <Folder size={13} aria-hidden="true" className="shrink-0 text-ink-4" />}
        <span className="min-w-0 flex-1 wrap-anywhere" translate={own ? 'no' : undefined}>{label}</span><span className="text-[11px] text-ink-3 tabular-nums">{count}</span>
      </button>
    </li>
  );
  const walk = (nodes, prefix, depth) => nodes.flatMap(n => { const path = prefix ? prefix + SEP + n.name : n.name; return [row(path, n.name, entries.filter(e => inCategory(e, path)).length, depth, true), ...walk(n.children || [], path, depth + 1)]; });
  const loose = entries.filter(e => !e.category).length;
  return (
    <nav aria-label="Catégories" className="hidden xl:block w-56 shrink-0">
      <ul className="space-y-0.5">{row('', 'Tous les articles', entries.length, 0)}{walk(tree, '', 0)}{loose > 0 && row(NO_CATEGORY, 'Sans catégorie', loose, 0)}</ul>
    </nav>
  );
}

function Articles({ data, reload, canManage, tree }) {
  const { entries } = data;
  const choices = useKbChoices(canManage);
  const categories = useMemo(() => categoriesOf(entries), [entries]);
  const filters = useMemo(() => [
    { id: 'statut', label: 'Statut', options: STATE_OPTIONS, match: (e, v) => stateOf(e) === v },
    { id: 'categorie', label: 'Catégorie', options: [{ value: NO_CATEGORY, label: 'Sans catégorie' }, ...categories.map(c => ({ value: c, label: c }))], match: inCategory },
    { id: 'relire', label: 'À revoir', options: [{ value: 'due', label: 'Date de relecture passée' }, { value: 'expire', label: 'Expiré' }, { value: 'avis', label: 'Jugé peu utile' }, { value: 'valider', label: 'À valider' }, { value: 'corriger', label: 'À corriger' }], match: (e, v) => (v === 'due' ? isDue(e) : v === 'expire' ? isExpired(e) : v === 'valider' ? waits(e) : v === 'corriger' ? e.problems.length > 0 : isPoor(e)) },
    { id: 'visible', label: 'Visible par', options: VISIBILITY, match: (e, v) => e.visibility === v },
    { id: 'auteur', label: 'Auteur', options: names(entries.map(e => e.created_by_tag)), match: (e, v) => e.created_by_tag === v },
    { id: 'responsable', label: 'Responsable', options: names(entries.map(e => e.owner_tag)), match: (e, v) => e.owner_tag === v },
    { id: 'langue', label: 'Langue', options: Object.entries(LANG_LABELS).map(([value, label]) => ({ value, label })), match: (e, v) => e.lang === v },
  ], [entries, categories]);
  const each = change => async (rows, value) => { await eachRow(rows, e => change(e, value)); await reload(); };
  const patch = body => each((e, v) => api.patch(`/faq/${e.id}`, body(v)));
  const actions = !canManage ? [] : [
    { id: 'statut', label: 'Changer le statut…', options: [{ value: 'published', label: data.approval && !data.canApprove ? 'Soumettre pour validation' : 'Publié' }, { value: 'draft', label: 'Brouillon' }], run: patch(v => ({ status: v })) },
    { id: 'categorie', label: 'Ranger dans…', options: [{ value: NO_CATEGORY, label: 'Sans catégorie' }, ...categories.map(c => ({ value: c, label: c }))], run: patch(v => ({ category: v === NO_CATEGORY ? '' : v })) },
    { id: 'visible', label: 'Visible par…', options: VISIBILITY.filter(v => ['members', 'public', 'staff'].includes(v.value)), run: patch(v => ({ visibility: v })) },
    { id: 'responsable', label: 'Responsable…', options: choices.staff.map(u => ({ value: u.user_id, label: u.username })), run: patch(v => ({ owner_id: v })) },
    { id: 'actif', label: 'Activer ou désactiver…', options: [{ value: 'on', label: 'Activer' }, { value: 'off', label: 'Désactiver' }], run: patch(v => ({ active: v === 'on' })) },
    { id: 'relu', label: 'Marquer comme relu', run: each(e => api.post(`/faq/${e.id}/reviewed`)) },
    { id: 'export', label: 'Exporter en Markdown', run: async rows => { Object.assign(document.createElement('a'), { href: `/api/faq/export?ids=${rows.map(e => e.id).join(',')}`, download: '' }).click(); } },
    { id: 'supprimer', label: 'Supprimer', run: async rows => { if (await confirmToast(`Supprimer ${rows.length} article(s) ?`)) await each(e => api.delete(`/faq/${e.id}`))(rows); } },
  ];
  return (
    <div className="flex gap-6 items-start">
      <CategoryNav entries={entries} tree={tree} />
      <div className="min-w-0 flex-1">
        <DataList id="articles" label="Articles" rows={entries} columns={COLUMNS} filters={filters} actions={actions} href={e => `/faq/${e.id}`} defaultSort="maj:desc" searchLabel="Chercher un article"
          search={q => api.get('/faq/search', { params: { q } }).then(r => r.data.ids || [])} empty="Aucun article pour l'instant." />
      </div>
    </div>
  );
}

// What waits for someone: [id, title, tone, icon, what the card says, the articles]
const groupsOf = (entries, canManage) => [
  ['corriger', 'À corriger', 'text-red-400', AlertTriangle, n => `${n} article(s) avec un lien, une image ou un lecteur qui n'existe plus`, entries.filter(e => e.problems.length)],
  ['valider', 'À valider', 'text-sky-400', ShieldCheck, n => `${n} article(s) ou modification(s) en attente de validation`, entries.filter(waits)],
  ['relire', 'À relire', 'text-amber-400', CalendarClock, n => `${n} article(s) dont la date de relecture est passée`, entries.filter(isDue)],
  ['avis', 'Jugés peu utiles', 'text-amber-400', ThumbsDown, n => `${n} article(s) que moins d'un lecteur sur deux trouve utiles`, entries.filter(isPoor)],
  ['brouillons', 'Brouillons à publier', 'text-amber-400', FilePen, n => `${n} brouillon(s) à côté d'un article publié`, canManage ? entries.filter(e => e.draft) : []],
  ['expires', 'Expirés', 'text-ink-3', CalendarX, n => `${n} article(s) expiré(s), que les lecteurs ne voient plus`, entries.filter(isExpired)],
  ['refuses', 'Refusés, à reprendre', 'text-ink-3', Undo2, n => `${n} article(s) refusé(s), à reprendre`, entries.filter(e => e.review_comment && !waits(e))],
].filter(g => g[5].length);

// The state of the base above its list: what to look at first, one card per kind (v19.3)
function Attention({ data, canManage }) {
  const comments = data.entries.reduce((n, e) => n + e.comments, 0), [all, setAll] = useState(false);
  const cards = [
    ...groupsOf(data.entries, canManage).map(([id, title, tone, Icon, say, list]) => [id, Icon, tone, title, say(list.length), `/faq?onglet=a-traiter&quoi=${id}`]),
    ...(data.searches ? [['recherches', SearchX, 'text-amber-400', 'Recherches sans réponse', `${data.searches} recherche(s) qui n'ont rien donné aux lecteurs`, '/faq?onglet=lecteurs']] : []),
    ...(comments ? [['commentaires', MessageCircle, 'text-sky-400', 'Avis à lire', `${comments} commentaire(s) de lecteurs à traiter`, '/faq?onglet=lecteurs']] : []),
  ];
  if (!cards.length) return null;
  return (
    <section aria-label="À regarder" className="space-y-2">
      <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {(all ? cards : cards.slice(0, 4)).map(([id, Icon, tone, title, text, href]) => (
          <li key={id}><Link to={href} className="flex h-full items-center gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-2.5 hover:border-overlay/15">
            <Icon size={18} className={`shrink-0 ${tone}`} aria-hidden="true" /><span className="min-w-0 text-xs text-ink-3"><span className="block text-sm font-semibold text-ink-1">{title}</span><span className="block">{text}</span></span></Link></li>
        ))}
      </ul>
      {cards.length > 4 && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="tap text-xs text-primary-light underline">{all ? 'En voir moins' : `Voir les ${cards.length} points`}</button>}
    </section>
  );
}

function Todo({ data, reload, canManage, me }) {
  const { entries } = data;
  const [params, setParams] = useSearchParams();
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); await reload(); } catch (err) { failed(err); } };
  const reject = async e => { const comment = await askReject(); if (comment) act(() => api.post(`/faq/${e.id}/reject`, { comment }), 'Renvoyé à son auteur'); };
  const small = 'px-2 py-1 rounded-lg border border-overlay/10 text-ink-2 hover:text-ink-1';
  const edit = e => canManage && <Link to={`/faq/${e.id}/modifier`} className={small}>Modifier</Link>;
  // [what the line says, what can be done]
  const VIEW = {
    corriger: [problemsOf, edit],
    valider: [e => [e.pending_changes ? `Modification proposée par ${e.pending_changes.by || '—'}` : `Nouvel article de ${e.submitted_by_tag || e.created_by_tag || '—'}`], e => data.canApprove && <>
      <Link to={`/faq/${e.id}`} className={small}>{e.pending_changes ? 'Comparer' : 'Lire'}</Link>
      <button type="button" onClick={() => act(() => api.post(`/faq/${e.id}/approve`), 'Validé')} className="px-2 py-1 rounded-lg bg-emerald-700 text-white hover:bg-emerald-600 inline-flex items-center gap-1"><CheckCircle2 size={12} aria-hidden="true" />Valider</button>
      <button type="button" onClick={() => reject(e)} className="px-2 py-1 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-500/10">Refuser</button></>],
    relire: [e => [e.owner_tag ? `Responsable : ${e.owner_tag}` : 'Sans responsable'], e => (canManage || String(e.owner_id) === String(me)) && <button type="button" onClick={() => act(() => api.post(`/faq/${e.id}/reviewed`), 'Marqué comme relu')} className={small}>Marquer comme relu</button>],
    avis: [e => [`${usefulOf(e)} % sur ${votesOf(e)} avis`], e => <><Link to={`/faq/${e.id}?onglet=avis`} className={small}>Lire les avis</Link>{edit(e)}</>],
    brouillons: [e => [`Brouillon de ${e.draft_by_tag || '—'}, du ${fmtDate(e.draft_at)}`], e => <>{edit(e)}<button type="button" onClick={() => act(() => publishDraft(e), data.approval && !data.canApprove ? 'Envoyé pour validation' : 'Brouillon publié')} className={small}>{data.approval && !data.canApprove ? 'Soumettre pour validation' : 'Publier'}</button></>],
    expires: [() => ['Les lecteurs ne le voient plus'], edit],
    refuses: [e => [`Refusé : ${e.review_comment}`], edit],
  };
  const groups = groupsOf(entries, canManage), only = groups.some(g => g[0] === params.get('quoi')) ? params.get('quoi') : '';
  if (!groups.length) return <p className="rounded-2xl border border-dashed border-overlay/12 px-6 py-12 text-center text-sm text-ink-3">Rien n'attend : aucun article à valider ni à relire.</p>;
  return (
    <div className="space-y-4 max-w-4xl">
      <Views label="Ce qui est montré" value={only} onChange={v => setParams({ onglet: 'a-traiter', ...(v ? { quoi: v } : {}) }, { replace: true })} options={[['', 'Tout', 0], ...groups.map(g => [g[0], g[1], g[5].length])]} />
      {groups.filter(g => !only || g[0] === only).map(([id, title, , , , list]) => (
        <section key={id} className={CARD}>
          <h2 className="text-sm font-semibold text-ink-1">{`${title} (${list.length})`}</h2>
          <ul className="mt-2 divide-y divide-overlay/5">{list.map(e => <li key={e.id} className="flex flex-wrap items-center gap-2 py-2.5 text-xs"><div className="flex-1 min-w-48 text-sm"><Link to={`/faq/${e.id}`} translate="no" className="font-medium text-ink-1 hover:text-primary-light wrap-anywhere">{e.pending_changes?.question || e.question}</Link>{VIEW[id][0](e).map(t => <p key={t} className="text-xs text-ink-3">{t}</p>)}</div>{VIEW[id][1](e)}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}

// Ready-made starts (v19.3): each opens the editor, nothing exists before it is saved
function Templates() {
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-3 max-w-3xl">Choisis ce que tu veux écrire : le plan est déjà là, il reste à remplir. Rien n'est créé avant l'enregistrement.</p>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {TEMPLATES.map(x => (
          <li key={x.id}><Link to={`/faq/nouveau?modele=${x.id}`} className="flex h-full items-start gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3 hover:border-overlay/15">
            <span aria-hidden="true" className="text-xl">{x.icon}</span><span className="min-w-0"><span className="block text-sm font-semibold text-ink-1">{x.title}</span><span className="block text-xs text-ink-3">{x.text}</span></span></Link></li>
        ))}
      </ul>
      <Link to="/faq/nouveau" className={SECONDARY}><Plus size={13} aria-hidden="true" />Article vide</Link>
    </div>
  );
}

function Setting({ icon: Icon, title, text, on, onToggle, names: [yes, no] = ['Active', 'Désactivée'], children }) {
  return (
    <section className={`${CARD} flex items-center gap-3 flex-wrap`}>
      <Icon size={16} className="text-primary-light shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-48"><h2 className="text-sm font-semibold text-ink-1">{title}</h2><p className="text-xs text-ink-3 mt-0.5">{text}</p></div>
      {children}
      {onToggle ? <button type="button" onClick={onToggle} role="switch" aria-checked={on} aria-label={`${title} : ${on ? yes : no}`} className={`px-3 py-2 rounded-xl text-xs font-semibold border ${on ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20' : 'bg-overlay/4 text-ink-3 border-overlay/8'}`}>{on ? yes : no}</button>
        : <span className="text-xs text-ink-3">{on ? yes : no}</span>}
    </section>
  );
}

function Settings({ data, reload, founder, canManage }) {
  const [sample, setSample] = useState(''), [preview, setPreview] = useState(null);
  const put = (url, enabled, ok) => async () => { try { await api.put(url, { enabled }); toast.success(ok); await reload(); } catch (err) { failed(err); } };
  const test = async e => { e.preventDefault(); if (!sample.trim()) return; try { setPreview((await api.post('/faq/preview', { message: sample })).data); } catch (err) { failed(err); } };
  const publicCount = data.entries.filter(e => e.visibility === 'public' && stateOf(e) === 'published').length;
  return (
    <div className="space-y-4 max-w-4xl">
      <Setting icon={MessageCircle} title="FAQ en MP" text="Avant d'ouvrir un ticket, le bot propose en message privé les articles qui répondent à la question." on={data.enabled} names={['Activée', 'Désactivée']} onToggle={canManage && put('/faq/enabled', !data.enabled, data.enabled ? 'FAQ automatique désactivée' : 'FAQ automatique activée')} />
      <Setting icon={Globe} title="Base de connaissances publique" on={data.kbPublic} names={['En ligne', 'Hors ligne']} onToggle={founder && put('/faq/public', !data.kbPublic, data.kbPublic ? 'Page publique désactivée' : 'Page publique activée')}
        text={data.kbPublic ? `En ligne, lisible sans connexion : ${publicCount} article(s) public(s).` : 'Hors ligne. Une fois activée, les articles « Tout le monde » sont lisibles sans connexion et suggérés dans le widget.'}>
        {data.kbPublic && <a href={data.kbUrl} target="_blank" rel="noreferrer" className={SECONDARY}><ExternalLink size={13} aria-hidden="true" />Ouvrir la page</a>}
      </Setting>
      <Setting icon={ShieldCheck} title="Validation avant publication" on={data.approval} onToggle={founder && put('/faq/approval', !data.approval, data.approval ? 'Validation désactivée' : 'Validation activée')}
        text={data.approval ? 'Active : un article ou une modification est publié une fois validé par un fondateur ou la permission « Valider les articles ».' : 'Désactivée : les personnes qui gèrent la base publient directement.'} />
      <section className={CARD}>
        <h2 className="text-sm font-semibold text-ink-1 flex items-center gap-2"><FlaskConical size={14} aria-hidden="true" />Tester un message de membre</h2>
        <form onSubmit={test} className="mt-2 flex gap-2"><input value={sample} maxLength={2000} onChange={e => setSample(e.target.value)} placeholder="Message" aria-label="Message de membre à tester" className={INPUT} /><button type="submit" className={SECONDARY}>Tester</button></form>
        {preview && (preview.length === 0 ? <p role="status" className="mt-2 text-xs text-ink-3">Aucun article proposé</p>
          : <ul role="status" className="mt-2 text-xs text-ink-2 space-y-1">{preview.map(p => <li key={p.id}><Link to={`/faq/${p.id}`} translate="no" className="text-primary-light hover:underline">{p.question}</Link> <span className="text-ink-3">{`(score ${p.score})`}</span></li>)}</ul>)}
      </section>
    </div>
  );
}

export default function KbList({ kb: { data, reload, canManage, user } }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tree, setTree] = useState([]);
  useEffect(() => { api.get('/faq/tree').then(r => setTree(Array.isArray(r.data?.categories) ? r.data.categories : [])).catch(() => {}); }, [data]);
  const todo = new Set(groupsOf(data.entries, canManage).flatMap(g => g[5].map(e => e.id))).size;
  const heard = data.searches + data.entries.reduce((n, e) => n + e.comments, 0);
  const tabs = [['articles', 'Articles'], ['a-traiter', 'À traiter', todo], ['arborescence', 'Arborescence'], ['lecteurs', 'Lecteurs', heard], ...(canManage ? [['modeles', 'Modèles'], ['reglages', 'Réglages']] : [])];
  const tab = tabs.some(t => t[0] === params.get('onglet')) ? params.get('onglet') : 'articles';
  // The filters of the list belong to it: another tab starts from a clean address
  const open = id => setParams(id === 'articles' ? {} : { onglet: id }, { replace: true });
  const move = e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = tabs[(tabs.findIndex(t => t[0] === tab) + step + tabs.length) % tabs.length][0];
    e.preventDefault(); open(next); document.getElementById(`onglet-${next}`)?.focus();
  };
  const importFiles = async ev => {
    const files = [...(ev.target.files || [])]; ev.target.value = '';
    if (!files.length) return;
    const fd = new FormData(); files.forEach(f => fd.append('files', f));
    try {
      const { data: r } = await api.post('/faq/import', fd);
      toast.success(`${r.created.length} article(s) importé(s), ${r.skipped.length} ignoré(s)`);
      if (r.skipped.length) toast(r.skipped.slice(0, 5).map(x => `${x.name} : ${x.reason}`).join('\n'));
      await reload();
    } catch (err) { failed(err); }
  };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-ink-1 mr-auto">Base de connaissances</h1>
        {canManage && <>
          <label className={`${SECONDARY} cursor-pointer focus-within:outline-2 focus-within:outline-primary`}><Upload size={13} aria-hidden="true" />Importer (.md, .zip)
            <input type="file" accept=".md,.markdown,.zip,text/markdown,application/zip" multiple onChange={importFiles} className="sr-only" /></label>
          <a href="/api/faq/export" download className={SECONDARY}><Download size={13} aria-hidden="true" />Exporter en Markdown</a>
          <button type="button" onClick={() => navigate('/faq/nouveau')} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvel article</button>
        </>}
      </div>
      <div role="tablist" aria-label="Sections de la base" onKeyDown={move} className="flex gap-1 border-b border-overlay/8 overflow-x-auto">
        {tabs.map(([id, label, count]) => (
          <button key={id} id={`onglet-${id}`} type="button" role="tab" aria-selected={id === tab} aria-controls="base-contenu" tabIndex={id === tab ? 0 : -1} onClick={() => open(id)}
            className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${id === tab ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}{count > 0 && <span className="ml-1.5 text-[11px] text-ink-3 tabular-nums">{count}</span>}</button>
        ))}
      </div>
      <div id="base-contenu" role="tabpanel" aria-labelledby={`onglet-${tab}`}>
        {tab === 'articles' && <div className="space-y-4"><Attention data={data} canManage={canManage} /><Articles data={data} reload={reload} canManage={canManage} tree={tree} /></div>}
        {tab === 'a-traiter' && <Todo data={data} reload={reload} canManage={canManage} me={user?.id} />}
        {tab === 'arborescence' && <div className={`${CARD} max-w-4xl`}><KbTree canEdit={canManage} onChange={reload} onOpenArticle={id => navigate(`/faq/${id}`)} /></div>}
        {tab === 'lecteurs' && <KbReaders data={data} reload={reload} canManage={canManage} me={user?.id} />}
        {tab === 'modeles' && <Templates />}
        {tab === 'reglages' && <Settings data={data} reload={reload} founder={user?.role === 'fondateur'} canManage={canManage} />}
      </div>
    </div>
  );
}
