import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import ArticleEditor from '../../components/kb/ArticleEditor';
import KbProperties from '../../components/kb/KbProperties';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { LANG_CODES, categoriesOf, day, failed, savedToast, updatedAt, useKbChoices } from '../../components/kb/kbShared';
import { readObjectDraft, writeObjectDraft } from '../../hooks/useDraft';
import { fmtDate } from '../../utils/format';

// Writing an article on a whole page (v15.5): the text, and its properties on the right. What is typed is
// kept in this browser until it is saved; only what changed is sent (what waits for validation keeps the rest).
const EMPTY = { question: '', answer: '', keywords: '', category: '', visibility: 'members', status: 'published', organization_id: null, team_id: null, view_grade_ids: [], review_at: null, expires_at: null, lang: null, translation_of: null, owner_id: null, review_every_days: null };
const FIELDS = Object.keys(EMPTY);
const formOf = e => Object.fromEntries(FIELDS.map(k => [k, k === 'review_at' || k === 'expires_at' ? day(e[k]) || null : e[k] ?? EMPTY[k]]));
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
const changes = (form, base) => Object.fromEntries(FIELDS.filter(k => !same(form[k], base[k])).map(k => [k, form[k]]));

// What a new article starts from: nothing, a search without result, or the article to translate
function startOf(params, entries) {
  const from = entries.find(e => e.id === Number(params.get('traduction_de')) && !e.translation_of);
  if (!from) return { ...EMPTY, question: (params.get('titre') || '').slice(0, 200) };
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
  const [form, setForm] = useState(() => ({ ...base, ...(draft?.value.form || {}) }));
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(false);
  const latest = useRef(form);
  latest.current = form;
  const saved = useRef(false);
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const dirty = Object.keys(changes(form, base)).length > 0;

  // Kept as it is typed, a moment after; also when the page is left before that
  const keep = useRef(null);
  keep.current = () => { if (saved.current) return; const mine = changes(latest.current, base); writeObjectDraft(key, Object.keys(mine).length ? { form: mine, from: entry ? String(updatedAt(entry)) : null } : null); };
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
      if (entry && !Object.keys(body).length) { saved.current = true; writeObjectDraft(key, null); navigate(`/faq/${entry.id}`); return; }
      const { data: row } = entry ? await api.patch(`/faq/${entry.id}`, body) : await api.post('/faq', body);
      saved.current = true; writeObjectDraft(key, null);
      savedToast(row, entry);
      await reload();
      navigate(`/faq/${row.id}`);
    } catch (err) { failed(err); setBusy(false); }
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
        setEntry(target); setBase(formOf(target)); setKey(`kb:${user?.guildId || ''}:${target.id}:`);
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
  const drop = () => { writeObjectDraft(key, null); setDraft(null); setForm(base); };
  const pending = entry?.pending_changes;
  const usePending = () => set(Object.fromEntries(FIELDS.filter(k => pending[k] !== undefined).map(k => [k, k === 'view_grade_ids' && typeof pending[k] === 'string' ? JSON.parse(pending[k]) : pending[k]])));
  const note = 'text-xs rounded-xl px-4 py-3 border';
  const goLive = form.status === 'published' && entry?.status !== 'published';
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
          <button type="button" disabled={busy} onClick={() => save()} title="Ctrl + S" className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{goLive ? (submits ? 'Soumettre pour validation' : 'Publier') : 'Enregistrer'}</button>
        </div>
      </div>
      <div className="p-4 sm:p-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] items-start">
        <div className="min-w-0 space-y-3">
          {draft && <p className={`${note} border-primary/25 bg-primary/8 text-ink-2`}><span>{`Texte non enregistré du ${fmtDate(new Date(draft.at))}, repris ici.`}</span>{entry && draft.value.from && draft.value.from !== String(updatedAt(entry)) && <> <strong>L'article a changé depuis : relis avant d'enregistrer.</strong></>} <button type="button" onClick={drop} className="underline text-primary-light">{entry ? 'Repartir de l\'article enregistré' : 'Repartir de zéro'}</button></p>}
          {submits && <p className={`${note} border-amber-500/20 bg-amber-500/10 text-amber-200`}>Les articles passent par une validation : ta modification d'un article publié sera visible des lecteurs une fois validée.</p>}
          {entry?.review_comment && <p className={`${note} border-red-500/20 bg-red-500/10 text-red-200`}><span>Refusé :</span> <span translate="no">{entry.review_comment}</span></p>}
          {pending && <p className={`${note} border-amber-500/20 bg-amber-500/10 text-amber-200`}><span>{`Une modification de ${pending.by || '—'} attend d'être validée.`}</span> <button type="button" onClick={usePending} className="underline">Partir de cette modification</button></p>}
          <label className="block"><span className="text-xs text-ink-3">Titre, comme la question d'un lecteur</span>
            <input value={form.question} onChange={e => set({ question: e.target.value })} maxLength={200} autoFocus={!entry} placeholder="Comment changer mon mot de passe ?"
              className="mt-1 w-full bg-surface-card border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-xl px-4 py-2.5 text-lg font-semibold focus:outline-hidden focus:border-primary" /></label>
          <ArticleEditor value={form.answer} onChange={v => set({ answer: v })} onSave={() => save()} upload={upload} />
        </div>
        <aside aria-label="Propriétés" className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-ink-1">Propriétés</h2>
          <KbProperties entry={entry} form={form} onChange={set} canManage choices={choices} categories={categoriesOf(data.entries)} originals={data.entries.filter(e => !e.translation_of && e.id !== entry?.id)} submits={submits} />
        </aside>
      </div>
    </div>
  );
}
