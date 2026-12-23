import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Download, ExternalLink, FlaskConical, Folder, FolderOpen, Globe, Loader2, MessageCircle, Plus, ShieldCheck, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DataList, { eachRow } from '../../components/DataList';
import KbTree from '../../components/KbTree';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { DueBadge, LANG_LABELS, NO_CATEGORY, PendingBadge, SEP, SHORT_VISIBILITY, STATE_OPTIONS, StateBadge, VISIBILITY, VisibilityBadge, askReject, categoriesOf, day, failed, isDue, isExpired, stateName, stateOf, updatedAt, useKbChoices, waits } from '../../components/kb/kbShared';
import { confirmToast } from '../../utils/confirmToast';
import { fmtDate, fmtDay } from '../../utils/format';

// Base de connaissances (v15.5): the categories and the list of the articles; what waits for someone,
// the tree, the readers and the settings each have their tab. An article opens on its own page.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const inCategory = (e, v) => (v === NO_CATEGORY ? !e.category : e.category === v || (e.category || '').startsWith(v + SEP));
const useful = e => { const n = (e.helpful_yes || 0) + (e.helpful_no || 0); return n ? Math.round((e.helpful_yes / n) * 100) : null; };

const COLUMNS = [
  { id: 'question', label: 'Article', text: e => e.question, render: e => <span className="inline-flex flex-wrap items-center gap-1.5"><span translate="no">{e.question}</span><PendingBadge entry={e} /><DueBadge entry={e} /></span> },
  { id: 'statut', label: 'Statut', text: stateName, render: e => <StateBadge entry={e} /> },
  { id: 'categorie', label: 'Catégorie', text: e => e.category || '', render: e => e.category && <span translate="no">{e.category}</span> },
  { id: 'visible', label: 'Visible par', text: e => SHORT_VISIBILITY[e.visibility] || '', render: e => <VisibilityBadge entry={e} /> },
  { id: 'auteur', label: 'Auteur', text: e => e.created_by_tag || '', render: e => e.created_by_tag && <span translate="no">{e.created_by_tag}</span> },
  { id: 'maj', label: 'Mise à jour', text: e => (updatedAt(e) ? fmtDate(updatedAt(e)) : ''), sort: e => (updatedAt(e) ? Date.parse(updatedAt(e)) : null) },
  { id: 'vues', label: 'Vues', text: e => String(e.view_count || 0), sort: e => e.view_count || 0 },
  { id: 'relire', label: 'À relire le', text: e => (e.review_at ? fmtDay(day(e.review_at)) : ''), sort: e => (e.review_at ? Date.parse(e.review_at) : null) },
  { id: 'utile', label: 'Utile', off: true, text: e => (useful(e) === null ? '' : `${useful(e)} %`), sort: useful },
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
    { id: 'relire', label: 'À revoir', options: [{ value: 'due', label: 'Date de relecture passée' }, { value: 'expire', label: 'Expiré' }, { value: 'avis', label: 'Jugé peu utile' }, { value: 'valider', label: 'À valider' }], match: (e, v) => (v === 'due' ? isDue(e) : v === 'expire' ? isExpired(e) : v === 'valider' ? waits(e) : useful(e) !== null && useful(e) < 50) },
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

// What waits for someone: to validate, to read again, expired
function Todo({ data, reload, canManage, me }) {
  const { entries } = data;
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); await reload(); } catch (err) { failed(err); } };
  const reject = async e => { const comment = await askReject(); if (comment) act(() => api.post(`/faq/${e.id}/reject`, { comment }), 'Renvoyé à son auteur'); };
  const link = e => <Link to={`/faq/${e.id}`} translate="no" className="font-medium text-ink-1 hover:text-primary-light wrap-anywhere">{e.pending_changes?.question || e.question}</Link>;
  const small = 'px-2 py-1 rounded-lg border border-overlay/10 text-ink-2 hover:text-ink-1';
  const groups = [
    ['À valider', entries.filter(waits), e => (e.pending_changes ? `Modification proposée par ${e.pending_changes.by || '—'}` : `Nouvel article de ${e.submitted_by_tag || e.created_by_tag || '—'}`), e => data.canApprove && <>
      <Link to={`/faq/${e.id}`} className={small}>{e.pending_changes ? 'Comparer' : 'Lire'}</Link>
      <button type="button" onClick={() => act(() => api.post(`/faq/${e.id}/approve`), 'Validé')} className="px-2 py-1 rounded-lg bg-emerald-700 text-white hover:bg-emerald-600 inline-flex items-center gap-1"><CheckCircle2 size={12} aria-hidden="true" />Valider</button>
      <button type="button" onClick={() => reject(e)} className="px-2 py-1 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-500/10">Refuser</button></>],
    ['À relire', entries.filter(isDue), e => (e.owner_tag ? `Responsable : ${e.owner_tag}` : 'Sans responsable'), e => (canManage || String(e.owner_id) === String(me)) && <button type="button" onClick={() => act(() => api.post(`/faq/${e.id}/reviewed`), 'Marqué comme relu')} className={small}>Marquer comme relu</button>],
    ['Expirés', entries.filter(isExpired), () => 'Les lecteurs ne le voient plus', e => canManage && <Link to={`/faq/${e.id}/modifier`} className={small}>Modifier</Link>],
    ['Refusés, à reprendre', entries.filter(e => e.review_comment && !waits(e)), e => `Refusé : ${e.review_comment}`, e => canManage && <Link to={`/faq/${e.id}/modifier`} className={small}>Modifier</Link>],
  ].filter(g => g[1].length);
  if (!groups.length) return <p className="rounded-2xl border border-dashed border-overlay/12 px-6 py-12 text-center text-sm text-ink-3">Rien n'attend : aucun article à valider ni à relire.</p>;
  return (
    <div className="space-y-4 max-w-4xl">
      {groups.map(([title, list, note, actions]) => (
        <section key={title} className={CARD}>
          <h2 className="text-sm font-semibold text-ink-1">{`${title} (${list.length})`}</h2>
          <ul className="mt-2 divide-y divide-overlay/5">{list.map(e => <li key={e.id} className="flex flex-wrap items-center gap-2 py-2.5 text-xs"><div className="flex-1 min-w-48 text-sm">{link(e)}<p className="text-xs text-ink-3">{note(e)}</p></div>{actions(e)}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}

// What readers say and look for (v5.6): comments, most useful, searches without results
function Readers({ entries, canManage }) {
  const [d, setD] = useState(null);
  const load = () => api.get('/faq/insights').then(r => setD(r.data && Array.isArray(r.data.misses) ? r.data : false)).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  const shown = entries.reduce((n, e) => n + (e.shown_count || 0), 0), solved = entries.reduce((n, e) => n + (e.solved_count || 0), 0);
  const wipe = async () => { if (!await confirmToast('Effacer la liste des recherches sans résultat ?')) return; try { await api.delete('/faq/insights/searches'); load(); } catch (err) { failed(err); } };
  const none = text => <p className="mt-2 text-xs text-ink-3">{text}</p>;
  return (
    <div className="space-y-4 max-w-5xl">
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[['Articles actifs', entries.filter(e => e.active).length], ['Réponses proposées', shown], ['Questions résolues sans ticket', `${solved}${shown ? ` (${Math.round((solved / shown) * 100)} %)` : ''}`]].map(([label, value]) => (
          <div key={label} className={CARD}><dt className="text-[11px] text-ink-3">{label}</dt><dd className="text-2xl font-bold text-ink-1 tabular-nums mt-1">{value}</dd></div>
        ))}
      </dl>
      {d === null ? <Loader2 size={16} className="animate-spin text-ink-4" /> : !d ? <p className="text-sm text-ink-3">Indisponible.</p> : (
        <div className="grid gap-4 md:grid-cols-2 items-start">
          <section className={CARD}>
            <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-ink-1">Recherches sans résultat</h2>{canManage && d.misses.length > 0 && <button type="button" onClick={wipe} className="text-xs text-ink-3 hover:text-ink-1 underline">Effacer la liste</button>}</div>
            {d.misses.length ? <ul className="mt-2 divide-y divide-overlay/5">{d.misses.map(m => (
              <li key={m.query} className="flex items-center gap-2 py-1.5 text-xs text-ink-2"><span className="min-w-0 flex-1 wrap-anywhere" translate="no">{m.query}</span><span className="text-ink-3 tabular-nums">{`${m.misses} recherche(s)`}</span>
                {canManage && <Link to={`/faq/nouveau?titre=${encodeURIComponent(m.query)}`} className="text-primary-light hover:underline">Écrire l'article</Link>}</li>
            ))}</ul> : none('Rien pour l\'instant.')}
          </section>
          <section className={CARD}><h2 className="text-sm font-semibold text-ink-1">Avis des lecteurs</h2>
            {d.feedback.length ? <ul className="mt-2 divide-y divide-overlay/5">{d.feedback.map(f => <li key={f.id} className="py-1.5 text-xs text-ink-2"><span aria-hidden="true">{f.helpful ? '👍' : '👎'}</span><span className="sr-only">{f.helpful ? 'Utile' : 'Pas utile'}</span> <Link to={`/faq/${f.faq_id}`} translate="no" className="text-primary-light hover:underline">{f.question}</Link><p translate="no">{f.comment}</p></li>)}</ul> : none('Aucun commentaire.')}
          </section>
          {d.useful?.length > 0 && <section className={CARD}><h2 className="text-sm font-semibold text-ink-1">Les plus utiles</h2>
            <ul className="mt-2 divide-y divide-overlay/5">{d.useful.map(a => <li key={a.id} className="flex gap-2 py-1.5 text-xs"><Link to={`/faq/${a.id}`} translate="no" className="min-w-0 flex-1 text-ink-2 hover:text-primary-light">{a.question}</Link><span className="text-ink-3 tabular-nums">{`${a.helpful_yes} oui · ${a.helpful_no} non`}</span></li>)}</ul></section>}
          {d.review.length > 0 && <section className={CARD}><h2 className="text-sm font-semibold text-ink-1">À relire ou bientôt expirés</h2>
            <ul className="mt-2 divide-y divide-overlay/5">{d.review.map(a => <li key={a.id} className="py-1.5 text-xs"><Link to={`/faq/${a.id}`} translate="no" className="text-ink-2 hover:text-primary-light">{a.question}</Link></li>)}</ul></section>}
        </div>
      )}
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
  const todo = data.entries.filter(e => waits(e) || isDue(e) || isExpired(e) || e.review_comment).length;
  const tabs = [['articles', 'Articles'], ['a-traiter', 'À traiter', todo], ['arborescence', 'Arborescence'], ['lecteurs', 'Lecteurs'], ...(canManage ? [['reglages', 'Réglages']] : [])];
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
        {tab === 'articles' && <Articles data={data} reload={reload} canManage={canManage} tree={tree} />}
        {tab === 'a-traiter' && <Todo data={data} reload={reload} canManage={canManage} me={user?.id} />}
        {tab === 'arborescence' && <div className={`${CARD} max-w-4xl`}><KbTree canEdit={canManage} onChange={reload} onOpenArticle={id => navigate(`/faq/${id}`)} /></div>}
        {tab === 'lecteurs' && <Readers entries={data.entries} canManage={canManage} />}
        {tab === 'reglages' && <Settings data={data} reload={reload} founder={user?.role === 'fondateur'} canManage={canManage} />}
      </div>
    </div>
  );
}
