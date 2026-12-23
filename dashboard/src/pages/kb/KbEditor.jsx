import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronRight, Lightbulb, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import ArticleEditor from '../../components/kb/ArticleEditor';
import ArticleContent from '../../components/kb/ArticleContent';
import KbProperties from '../../components/kb/KbProperties';
import { checksOf } from '../../components/kb/articleChecks';
import { templateOf } from '../../components/kb/articleTemplates';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { INPUT } from '../../components/ObjectPicker';
import { LANG_CODES, SHORT_VISIBILITY, categoriesOf, confirmDrop, day, failed, markSearch, savedToast, updatedAt, useKbChoices } from '../../components/kb/kbShared';
import { readObjectDraft, writeObjectDraft } from '../../hooks/useDraft';
import { translateText } from '../../i18n';
import { fmtDate } from '../../utils/format';

// Writing an article on a whole page (v15.5): the text, and its properties on the right. What is typed is
// kept in this browser until it is saved; only what changed is sent (what waits for validation keeps the rest).
// v19.3: a published article can be worked on as a draft kept by the space, readers keeping the published
// text; beside it, the article as they will see it and what is worth a look before publishing.
const EMPTY = { question: '', answer: '', keywords: '', category: '', visibility: 'members', status: 'published', organization_id: null, team_id: null, view_grade_ids: [], review_at: null, expires_at: null, lang: null, translation_of: null, owner_id: null, review_every_days: null };
const FIELDS = Object.keys(EMPTY);
const formOf = e => Object.fromEntries(FIELDS.map(k => [k, k === 'review_at' || k === 'expires_at' ? day(e[k]) || null : e[k] ?? EMPTY[k]]));
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
const changes = (form, base) => Object.fromEntries(FIELDS.filter(k => !same(form[k], base[k])).map(k => [k, form[k]]));

// The published text with what waits in its draft
const withDraft = (base, e) => (e?.draft ? { ...base, ...formOf({ ...base, ...e.draft }) } : base);
const stampOf = e => [updatedAt(e), e.draft_at].filter(Boolean).join('|');

// What a new article starts from: nothing, a template, a search without result, a category, or the article to translate
function startOf(params, entries) {
  const from = entries.find(e => e.id === Number(params.get('traduction_de')) && !e.translation_of);
  if (!from) {
    const model = templateOf(params.get('modele'))?.make(translateText), title = (params.get('titre') || '').slice(0, 200);
    return { ...EMPTY, ...model, ...(title ? { question: title } : {}), category: (params.get('categorie') || '').slice(0, 255) };
  }
  const lang = params.get('langue');
  return { ...formOf(from), status: 'draft', review_at: null, expires_at: null, translation_of: from.id, lang: LANG_CODES.includes(lang) ? lang : null };
}

export default function KbEditor({ kb: { data, reload, canManage, user }, id, onCreated }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const choices = useKbChoices(true);
  const [entry, setEntry] = useState(() => data.entries.find(e => e.id === id) || null);
  const [base, setBase] = useState(() => (entry ? formOf(entry) : startOf(params, data.entries)));
  // One draft per article, one for a new article, one per translation being started
  const [key, setKey] = useState(() => `kb:${user?.guildId || ''}:${id || (params.get('traduction_de') ? `tr${params.get('traduction_de')}-${params.get('langue') || ''}` : 'new')}:`);
  const [draft, setDraft] = useState(() => readObjectDraft(key));
  // Where this writing starts: the published text, or the draft kept by the space
  const [start, setStart] = useState(() => withDraft(base, entry));
  const [form, setForm] = useState(() => ({ ...start, ...(draft?.value.form || {}) }));
  const [note, setNote] = useState('');
  const [side, setSide] = useState('proprietes');
  const search = useRef(params.get('recherche'));
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(false);
  const latest = useRef(form);
  latest.current = form;
  const saved = useRef(false);
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const dirty = Object.keys(changes(form, start)).length > 0;

  // Kept as it is typed, a moment after; also when the page is left before that
  const keep = useRef(null);
  keep.current = () => { if (saved.current) return; const mine = changes(latest.current, start); writeObjectDraft(key, Object.keys(mine).length ? { form: mine, from: entry ? stampOf(entry) : null } : null); };
  useEffect(() => { const t = setTimeout(() => { keep.current(); setKept(dirty); }, 500); return () => clearTimeout(t); }, [form]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const now = () => keep.current();
    window.addEventListener('pagehide', now);
    return () => { window.removeEventListener('pagehide', now); now(); };
  }, []);

  if (!canManage) return <p className="p-6 text-sm text-ink-3">Il faut la permission « Paramètres » pour écrire dans la base.</p>;
  if (id && !entry) return <div className="p-6 space-y-2"><h1 className="text-lg font-bold text-ink-1">Article introuvable</h1><Link to="/faq" className="text-sm text-primary-light hover:underline">Base de connaissances</Link></div>;

  const submits = data.approval && !data.canApprove;
  const incomplete = f => (f.visibility === 'organization' && !f.organization_id ? 'Choisis l\'organisation qui verra l\'article' : f.visibility === 'team' && !f.team_id ? 'Choisis l\'équipe qui verra l\'article' : f.visibility === 'grades' && !f.view_grade_ids?.length ? 'Choisis les grades qui verront l\'article' : null);
  const save = async (status = null) => {
    const f = { ...latest.current, ...(status ? { status } : {}) };
    const missing = !f.question.trim() || !f.answer.trim() ? 'Titre et texte requis' : incomplete(f);
    if (missing) { toast.error(missing); return; }
    if (busy) return;
    setBusy(true);
    try {
      const body = entry ? changes(f, base) : f;
      if (!entry && !f.owner_id) delete body.owner_id; // the author owns it by default (web/routes/faq.js)
      if (entry?.draft) body.fromDraft = true;
      if (entry && note.trim()) body.note = note;
      if (entry && !entry.draft && !Object.keys(changes(f, base)).length) { saved.current = true; writeObjectDraft(key, null); navigate(`/faq/${entry.id}`); return; }
      const { data: row } = entry ? await api.patch(`/faq/${entry.id}`, body) : await api.post('/faq', body);
      saved.current = true; writeObjectDraft(key, null);
      savedToast(row, entry);
      // A search without result that led here has its answer
      if (!entry && search.current) await markSearch(search.current, 'done', row.id).catch(() => null);
      await reload();
      navigate(`/faq/${row.id}`);
    } catch (err) { failed(err); setBusy(false); }
  };
  // A published article kept as a draft: the space keeps it, readers see nothing of it
  const live = entry?.status === 'published';
  const keepDraft = async () => {
    if (busy) return;
    if (!latest.current.question.trim() || !latest.current.answer.trim()) { toast.error('Titre et texte requis'); return; }
    setBusy(true);
    try {
      const { data: row } = await api.put(`/faq/${entry.id}/draft`, { ...changes(latest.current, base), since: entry.draft_at || null });
      writeObjectDraft(key, null); setDraft(null);
      setEntry(row); setStart(latest.current);
      toast.success('Brouillon enregistré : les lecteurs voient toujours le texte publié');
      reload();
    } catch (err) { failed(err); }
    setBusy(false);
  };
  const leaveDraft = async () => {
    if (!await confirmDrop()) return;
    try {
      const { data: row } = await api.delete(`/faq/${entry.id}/draft`);
      writeObjectDraft(key, null); setDraft(null);
      setEntry(row); setStart(base); setForm(base);
      reload();
    } catch (err) { failed(err); }
  };
  // An image belongs to an article: a new one is first saved as a draft
  const upload = async file => {
    if (file.size > 5 * 1024 * 1024) { toast.error('Image trop lourde (5 Mo au plus)'); return null; }
    let target = entry;
    try {
      if (!target) {
        const f = latest.current;
        if (!f.question.trim()) { toast.error('Donne d\'abord un titre à l\'article'); return null; }
        const missing = incomplete(f);
        if (missing) { toast.error(missing); return null; }
        const body = { ...f, status: 'draft', answer: f.answer.trim() || f.question };
        if (!body.owner_id) delete body.owner_id;
        target = (await api.post('/faq', body)).data;
        writeObjectDraft(key, null);
        setEntry(target); setBase(formOf(target)); setStart(formOf(target)); setKey(`kb:${user?.guildId || ''}:${target.id}:`);
        setForm(x => ({ ...x, owner_id: x.owner_id || target.owner_id }));
        toast('Article enregistré en brouillon pour y mettre l\'image');
        reload();
        onCreated(target.id);
        navigate(`/faq/${target.id}/modifier`, { replace: true });
      }
      const fd = new FormData(); fd.append('file', file);
      const { data: r } = await api.post(`/faq/${target.id}/images`, fd);
      toast.success('Image ajoutée');
      return r.markdown;
    } catch (err) { failed(err); return null; }
  };
  const drop = () => { writeObjectDraft(key, null); setDraft(null); setForm(start); };
  const pending = entry?.pending_changes;
  const usePending = () => set(Object.fromEntries(FIELDS.filter(k => pending[k] !== undefined).map(k => [k, k === 'view_grade_ids' && typeof pending[k] === 'string' ? JSON.parse(pending[k]) : pending[k]])));
  const tip = 'text-xs rounded-xl px-4 py-3 border';
  const online = form.status === 'published';
  const checks = checksOf(form, { id: entry?.id, entries: data.entries });
  const textChanged = live && ['question', 'answer', 'category'].some(k => !same(form[k], base[k]));
  const sides = [['proprietes', 'Propriétés'], ['lecteur', 'Vu par le lecteur']];
  const fine = <p className="flex items-center gap-1.5 text-xs text-emerald-300"><CheckCircle2 size={13} aria-hidden="true" />Rien à signaler.</p>;
  return (
    <div onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.defaultPrevented) { e.preventDefault(); save(); } }}>
      <div className="sticky top-0 z-10 glass-dark border-b border-overlay/6 pl-14 lg:pl-6 pr-3 sm:pr-6 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="Fil d'Ariane" className="flex flex-wrap items-center gap-x-1.5 text-sm min-w-0">
          <Link to="/faq" className="py-0.5 font-medium text-primary-light hover:underline">Base de connaissances</Link><ChevronRight size={14} className="text-ink-4 shrink-0" aria-hidden="true" />
          {entry && <><Link to={`/faq/${entry.id}`} translate="no" className="py-0.5 max-w-48 truncate text-primary-light hover:underline">{entry.question}</Link><ChevronRight size={14} className="text-ink-4 shrink-0" aria-hidden="true" /></>}
          <h1 aria-current="page" className="font-semibold text-ink-1 whitespace-nowrap">{entry ? 'Modifier' : 'Nouvel article'}</h1>
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <span role="status" className="text-xs text-ink-3 mr-1">{!dirty ? '' : kept ? 'Gardé sur cet appareil, pas encore enregistré' : ''}</span>
          <button type="button" onClick={() => navigate(entry ? `/faq/${entry.id}` : '/faq')} className={SECONDARY}>Fermer</button>
          {(!entry || entry.status === 'draft') && form.status !== 'draft' && <button type="button" disabled={busy} onClick={() => save('draft')} className={SECONDARY}>Enregistrer en brouillon</button>}
          {live && online && <button type="button" disabled={busy || !dirty} onClick={keepDraft} className={`${SECONDARY} disabled:opacity-50`}>Enregistrer le brouillon</button>}
          <button type="button" disabled={busy} onClick={() => save()} title="Ctrl + S" className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{online ? (submits ? 'Soumettre pour validation' : 'Publier') : 'Enregistrer'}</button>
        </div>
      </div>
      <div className={`p-4 sm:p-6 grid gap-5 items-start ${side === 'lecteur' ? 'lg:grid-cols-2' : 'lg:grid-cols-[minmax(0,1fr)_20rem]'}`}>
        <div className="min-w-0 space-y-3">
          {draft && <p className={`${tip} border-primary/25 bg-primary/8 text-ink-2`}><span>{`Texte non enregistré du ${fmtDate(new Date(draft.at))}, repris ici.`}</span>{entry && draft.value.from && draft.value.from !== stampOf(entry) && <> <strong>L'article a changé depuis : relis avant d'enregistrer.</strong></>} <button type="button" onClick={drop} className="underline text-primary-light">{entry ? 'Repartir de l\'article enregistré' : 'Repartir de zéro'}</button></p>}
          {entry?.draft && <p className={`${tip} border-primary/25 bg-primary/8 text-ink-2`}><span>{`Brouillon de ${entry.draft_by_tag || '—'}, du ${fmtDate(entry.draft_at)}. Les lecteurs voient toujours le texte publié.`}</span> <button type="button" onClick={leaveDraft} className="underline text-primary-light">Abandonner le brouillon</button></p>}
          {submits && <p className={`${tip} border-amber-500/20 bg-amber-500/10 text-amber-200`}>Les articles passent par une validation : ta modification d'un article publié sera visible des lecteurs une fois validée.</p>}
          {entry?.review_comment && <p className={`${tip} border-red-500/20 bg-red-500/10 text-red-200`}><span>Refusé :</span> <span translate="no">{entry.review_comment}</span></p>}
          {pending && <p className={`${tip} border-amber-500/20 bg-amber-500/10 text-amber-200`}><span>{`Une modification de ${pending.by || '—'} attend d'être validée.`}</span> <button type="button" onClick={usePending} className="underline">Partir de cette modification</button></p>}
          <label className="block"><span className="text-xs text-ink-3">Titre, comme la question d'un lecteur</span>
            <input value={form.question} onChange={e => set({ question: e.target.value })} maxLength={200} autoFocus={!entry} placeholder="Comment changer mon mot de passe ?"
              className="mt-1 w-full bg-surface-card border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-xl px-4 py-2.5 text-lg font-semibold focus:outline-hidden focus:border-primary" /></label>
          <ArticleEditor value={form.answer} onChange={v => set({ answer: v })} onSave={() => save()} upload={upload} />
          {textChanged && <label className="block"><span className="text-xs text-ink-3">Ce qui change (facultatif), gardé avec la version</span>
            <input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="Nouveau délai de livraison" className={`mt-1 ${INPUT}`} /></label>}
        </div>
        <aside aria-label={sides.find(x => x[0] === side)[1]} className="min-w-0 space-y-4">
          <div role="group" aria-label="À côté du texte" className="flex flex-wrap gap-1.5">
            {sides.map(([k, name]) => <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)} className={`px-3 py-1.5 rounded-lg border text-xs ${side === k ? 'border-primary/40 bg-primary/15 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{name}</button>)}
          </div>
          {side === 'proprietes' ? (
            <section className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
              <h2 className="text-sm font-semibold text-ink-1">Propriétés</h2>
              <KbProperties entry={entry} form={form} onChange={set} canManage choices={choices} categories={categoriesOf(data.entries)} originals={data.entries.filter(e => !e.translation_of && e.id !== entry?.id)} submits={submits} />
            </section>
          ) : (
            <section className="rounded-2xl border border-overlay/8 bg-surface p-4 sm:p-6 space-y-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto" tabIndex={0} aria-label="L'article tel qu'il sera lu">
              {form.category && <p translate="no" className="text-xs font-semibold uppercase tracking-wide text-ink-3">{form.category}</p>}
              <h2 translate="no" className="text-xl font-bold text-ink-1 wrap-anywhere">{form.question || '…'}</h2>
              {form.answer.trim() ? <ArticleContent text={form.answer} heading={3} /> : <p className="text-sm text-ink-3">Rien à montrer pour l'instant.</p>}
              <p className="pt-3 border-t border-overlay/6 text-xs text-ink-3"><span>Lu par :</span> <span>{SHORT_VISIBILITY[form.visibility]}</span></p>
            </section>
          )}
          <section aria-label="Avant de publier" className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-2">
            <h2 className="text-sm font-semibold text-ink-1">Avant de publier</h2>
            {checks.length ? <ul className="space-y-1.5">{checks.map(c => <li key={c.key} className="flex gap-2 text-xs text-ink-2"><Lightbulb size={13} className="shrink-0 mt-0.5 text-amber-300" aria-hidden="true" /><span>{c.message}</span></li>)}</ul> : fine}
          </section>
        </aside>
      </div>
    </div>
  );
}
