import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Pencil, Trash2, X, HelpCircle, FlaskConical, Loader2, Globe, Lock, ExternalLink, ImagePlus, Download, Upload, CheckCircle2, ShieldCheck } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../utils/confirmToast';
import { useAuth } from '../App';
import FormatBar from '../components/FormatBar';
import KbTree from '../components/KbTree';
import { fmtDate } from '../utils/format';
import useDialog from '../hooks/useDialog';

const input = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:border-primary/50';

// Versions kept on each change of the text (v5.6), with « go back to this one »
function Revisions({ entryId, onRestored }) {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(`/faq/${entryId}/revisions`).then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList([])); }, [entryId]);
  if (!list?.length) return null;
  return (
    <details className="text-xs text-ink-3">
      <summary className="cursor-pointer select-none">{`Versions précédentes (${list.length})`}</summary>
      <ul className="mt-2 space-y-1.5 max-h-40 overflow-y-auto" tabIndex={0} role="region" aria-label="Versions précédentes">
        {list.map(v => (
          <li key={v.id} className="flex items-start gap-2"><span className="flex-1 truncate" title={v.answer}>{`${fmtDate(v.created_at)} · ${v.question}`}</span>
            <button type="button" onClick={async () => { try { await api.post(`/faq/${entryId}/revisions/${v.id}/restore`); toast.success('Version rétablie'); onRestored(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } }} className="text-primary-light underline shrink-0">Revenir à celle-ci</button></li>
        ))}
      </ul>
    </details>
  );
}

// An image in the answer (utils/kbImages.js, v6): sent, then inserted where the cursor is
function ArticleImage({ entryId, onAdded }) {
  const [busy, setBusy] = useState(false);
  if (!entryId) return <p className="text-[11px] text-ink-4 mt-1">Enregistre l'article une première fois pour y ajouter des images.</p>;
  const send = async e => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast.error('Image trop lourde (5 Mo au plus)'); return; }
    setBusy(true);
    try { const fd = new FormData(); fd.append('file', f); const { data } = await api.post(`/faq/${entryId}/images`, fd); onAdded(data.markdown); toast.success('Image ajoutée'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <label className="inline-flex items-center gap-1.5 mt-1 text-xs text-ink-3 hover:text-ink-1 cursor-pointer">
      <ImagePlus size={13} aria-hidden="true" /> {busy ? 'Envoi…' : 'Ajouter une image (PNG, JPEG, GIF, WebP, 5 Mo)'}
      <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={send} disabled={busy} className="sr-only" />
    </label>
  );
}

function EntryModal({ entry, categories, originals = [], approval = false, canApprove = false, onClose, onSave }) {
  const dialogRef = useDialog(onClose);
  const [form, setForm] = useState({ question: entry?.question || '', answer: entry?.answer || '', keywords: entry?.keywords || '', category: entry?.category || '', visibility: entry?.visibility || 'members',
    status: entry?.status || 'published', organization_id: entry?.organization_id || '', team_id: entry?.team_id || '', review_at: entry?.review_at ? String(entry.review_at).slice(0, 10) : '',
    expires_at: entry?.expires_at ? String(entry.expires_at).slice(0, 10) : '', lang: entry?.lang || '', translation_of: entry?.translation_of || '',
    view_grade_ids: entry?.view_grade_ids || [], owner_id: entry?.owner_id || '', review_every_days: entry?.review_every_days || '' });
  const answerRef = React.useRef(null);
  const [orgs, setOrgs] = useState([]);
  const [teams, setTeams] = useState([]);
  const [grades, setGrades] = useState([]);
  const [staff, setStaff] = useState([]);
  useEffect(() => {
    api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    api.get('/grades').then(r => setGrades(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    api.get('/tickets/staff').then(r => setStaff(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);
  // v12: with the validation on, someone who does not validate submits instead of publishing
  const submits = approval && !canApprove;
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const submit = async () => {
    if (!form.question.trim() || !form.answer.trim()) return toast.error('Question et réponse requises');
    setSaving(true);
    const body = { ...form, organization_id: form.organization_id || null, team_id: form.team_id || null, review_at: form.review_at || null, expires_at: form.expires_at || null, lang: form.lang || null, translation_of: form.translation_of || null,
      view_grade_ids: form.visibility === 'grades' ? form.view_grade_ids.map(Number) : [], owner_id: form.owner_id || null, review_every_days: form.review_every_days ? Number(form.review_every_days) : null };
    if (entry?.status === 'review' && form.status === 'review') delete body.status;
    try { await onSave(body); onClose(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div ref={dialogRef} className="bg-surface-card border border-overlay/8 rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink-1">{entry ? 'Modifier l\'article' : 'Nouvel article'}</h2>
          <button aria-label="Fermer" onClick={onClose} className="text-ink-3 hover:text-ink-2"><X size={16} /></button>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs text-ink-3">Question</span>
          <input value={form.question} onChange={e => set('question', e.target.value)} maxLength={200} placeholder="Comment changer mon mot de passe ?" className={input} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs text-ink-3">Réponse (envoyée en MP, affichée dans l'espace membre et la base publique)</span>
          <FormatBar textareaRef={answerRef} value={form.answer} setValue={v => set('answer', typeof v === 'function' ? v(form.answer) : v)} />
          <textarea ref={answerRef} value={form.answer} onChange={e => set('answer', e.target.value)} maxLength={5000} rows={7} className={`${input} resize-y`} />
          <ArticleImage entryId={entry?.id} onAdded={md => {
            const el = answerRef.current; const at = el ? el.selectionStart : form.answer.length;
            set('answer', `${form.answer.slice(0, at)}${at && form.answer[at - 1] !== '\n' ? '\n' : ''}${md}\n${form.answer.slice(at)}`);
          }} />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-3">Catégorie</span>
            <input value={form.category} onChange={e => set('category', e.target.value)} maxLength={80} list="faq-categories" placeholder="Compte, Facturation…" className={input} />
            <datalist id="faq-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-3">Visible par</span>
            <select value={form.visibility} onChange={e => set('visibility', e.target.value)} className={input}>
              <option value="members">Les membres connectés</option>
              <option value="public">Tout le monde (base publique)</option>
              <option value="organization">Une organisation</option>
              <option value="staff">Le staff seulement</option>
              <option value="team">Une équipe du staff</option>
              <option value="grades">Certains grades du staff</option>
            </select>
          </label>
        </div>
        {form.visibility === 'organization' && (
          <select value={form.organization_id} onChange={e => set('organization_id', e.target.value)} aria-label="Organisation qui voit l'article" className={input}>
            <option value="">Choisir l'organisation…</option>{orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        {form.visibility === 'grades' && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Grades qui voient l'article">
            {grades.map(g => {
              const on = form.view_grade_ids.map(Number).includes(g.id);
              return <button key={g.id} type="button" aria-pressed={on} onClick={() => set('view_grade_ids', on ? form.view_grade_ids.filter(x => Number(x) !== g.id) : [...form.view_grade_ids, g.id])}
                className={`px-2 py-1 rounded-lg text-xs border ${on ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{g.name}</button>;
            })}
            <p className="w-full text-[11px] text-ink-3">Les grades choisis et ceux au-dessus d'eux, comme la visibilité des tickets.</p>
          </div>
        )}
        {form.visibility === 'team' && (
          <select value={form.team_id} onChange={e => set('team_id', e.target.value)} aria-label="Équipe qui voit l'article" className={input}>
            <option value="">Choisir l'équipe…</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="block space-y-1.5"><span className="text-xs text-ink-3">État</span>
            <select value={form.status} onChange={e => set('status', e.target.value)} className={input}>
              <option value="published">{submits && entry?.status !== 'published' ? 'Soumettre pour validation' : 'Publié'}</option><option value="draft">Brouillon</option>
              {entry?.status === 'review' && <option value="review">En relecture</option>}
            </select></label>
          <label className="block space-y-1.5"><span className="text-xs text-ink-3">À relire le</span><input type="date" value={form.review_at} onChange={e => set('review_at', e.target.value)} className={input} /></label>
          <label className="block space-y-1.5"><span className="text-xs text-ink-3">Expire le</span><input type="date" value={form.expires_at} onChange={e => set('expires_at', e.target.value)} className={input} /></label>
          <label className="block space-y-1.5"><span className="text-xs text-ink-3">Langue</span>
            <select value={form.lang} onChange={e => set('lang', e.target.value)} className={input}><option value="">—</option>{['fr', 'en', 'es', 'de', 'it', 'pt'].map(l => <option key={l} value={l}>{l.toUpperCase()}</option>)}</select></label>
        </div>
        {originals.length > 0 && (
          <label className="block space-y-1.5"><span className="text-xs text-ink-3">Traduction de</span>
            <select value={form.translation_of} onChange={e => set('translation_of', e.target.value)} className={input}>
              <option value="">— (article original)</option>{originals.filter(o => o.id !== entry?.id).map(o => <option key={o.id} value={o.id}>{o.question}</option>)}
            </select></label>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1.5"><span className="text-xs text-ink-3">Responsable</span>
            <select value={form.owner_id} onChange={e => set('owner_id', e.target.value)} className={input}>
              <option value="">—</option>{staff.map(u => <option key={u.user_id} value={u.user_id}>{u.username}</option>)}
            </select></label>
          <label className="block space-y-1.5"><span className="text-xs text-ink-3">Relire tous les (jours)</span>
            <input type="number" min={7} max={730} value={form.review_every_days} onChange={e => set('review_every_days', e.target.value)} placeholder="180" className={input} /></label>
        </div>
        <p className="text-[11px] text-ink-3">Le responsable est prévenu le jour de la relecture ; « Marquer comme relu » fixe la suivante selon ce rythme.</p>
        {submits && <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">Les articles passent par une validation : ta modification d'un article publié sera visible des lecteurs une fois validée.</p>}
        {entry?.review_comment && <p className="text-xs text-red-200 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{`Refusé : ${entry.review_comment}`}</p>}
        {entry?.pending_changes && <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">{`Une modification de ${entry.pending_changes.by || '—'} attend d'être validée.`}</p>}
        {entry?.id && <Revisions entryId={entry.id} onRestored={onClose} />}
        <label className="block space-y-1.5">
          <span className="text-xs text-ink-3">Mots-clés (séparés par des virgules)</span>
          <input value={form.keywords} onChange={e => set('keywords', e.target.value)} maxLength={500} placeholder="mot de passe, mdp, connexion" className={input} />
        </label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm text-ink-3 hover:text-ink-1 hover:bg-overlay/5">Annuler</button>
          <button onClick={submit} disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-primary hover:bg-primary-light disabled:opacity-60">
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Faq() {
  const { user } = useAuth();
  const canManage = user?.role === 'fondateur' || user?.permissions?.includes('manage_settings');
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null); // entry, or {} for a new one
  const [sample, setSample] = useState('');
  const [preview, setPreview] = useState(null);
  const [query, setQuery] = useState('');
  // v12 (ROADMAP 5.2): ids of the articles found, the best first. « ?article=ID » (suggested in a ticket) shows that one
  const [found, setFound] = useState(() => { const id = Number(new URLSearchParams(window.location.search).get('article')); return id > 0 ? [id] : null; });

  const load = useCallback(() => {
    api.get('/faq').then(r => setData(r.data)).catch(err => toast.error(err.response?.data?.error || 'Erreur chargement'));
  }, []);
  useEffect(() => { load(); }, [load]);
  // v12: « ?edit=ID » (global search of the palette) opens that article
  const editId = Number(new URLSearchParams(window.location.search).get('edit')) || 0;
  useEffect(() => {
    if (!editId || !data?.entries) return;
    const e = data.entries.find(x => x.id === editId);
    if (e) setEditing(e);
    window.history.replaceState(null, '', window.location.pathname);
  }, [editId, data]);

  const save = async (form) => {
    const { data: saved } = editing?.id ? await api.patch(`/faq/${editing.id}`, form) : await api.post('/faq', form);
    toast.success(saved?.status === 'review' || (saved?.pending_changes && !editing?.pending_changes) ? 'Envoyé pour validation' : 'Article enregistré');
    load();
  };
  // v12 (ROADMAP 3.1): validation, review, Markdown
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); load(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const approve = e => act(() => api.post(`/faq/${e.id}/approve`), 'Validé');
  const reject = e => { const comment = window.prompt('Pourquoi ? (renvoyé à son auteur)'); if (comment) act(() => api.post(`/faq/${e.id}/reject`, { comment }), 'Renvoyé à son auteur'); };
  const reviewed = e => act(() => api.post(`/faq/${e.id}/reviewed`), 'Marqué comme relu');
  const toggleApproval = () => act(() => api.put('/faq/approval', { enabled: !data.approval }), data.approval ? 'Validation désactivée' : 'Validation activée');
  const importFiles = async ev => {
    const files = [...(ev.target.files || [])]; ev.target.value = '';
    if (!files.length) return;
    const fd = new FormData(); files.forEach(f => fd.append('files', f));
    try {
      const { data: r } = await api.post('/faq/import', fd);
      toast.success(`${r.created.length} article(s) importé(s), ${r.skipped.length} ignoré(s)`);
      if (r.skipped.length) toast(r.skipped.slice(0, 5).map(x => `${x.name} : ${x.reason}`).join('\n'));
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const toggleEntry = async (e) => {
    try { await api.patch(`/faq/${e.id}`, { active: !e.active }); load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const remove = async (e) => {
    if (!await confirmToast(`Supprimer « ${e.question} » ?`)) return;
    try { await api.delete(`/faq/${e.id}`); load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const togglePublic = async () => {
    try { await api.put('/faq/public', { enabled: !data.kbPublic }); load(); toast.success(data.kbPublic ? 'Page publique désactivée' : 'Page publique activée'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const toggleEnabled = async () => {
    try { await api.put('/faq/enabled', { enabled: !data.enabled }); load(); toast.success(data.enabled ? 'FAQ automatique désactivée' : 'FAQ automatique activée'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const runPreview = async () => {
    if (!sample.trim()) return;
    try { setPreview((await api.post('/faq/preview', { message: sample })).data); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const search = async ev => {
    ev.preventDefault();
    if (!query.trim()) { setFound(null); return; }
    try { setFound((await api.get('/faq/search', { params: { q: query.trim() } })).data.ids); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const clearSearch = () => { setQuery(''); setFound(null); };

  if (!data) return <div className="flex justify-center py-24"><Loader2 size={20} className="animate-spin text-ink-3" /></div>;
  const shown = data.entries.reduce((n, e) => n + e.shown_count, 0);
  const solved = data.entries.reduce((n, e) => n + e.solved_count, 0);
  const categories = [...new Set(data.entries.map(e => e.category).filter(Boolean))].sort();
  const publicCount = data.entries.filter(e => e.active && e.visibility === 'public').length;
  const toValidate = data.entries.filter(e => e.status === 'review' || e.pending_changes);
  const today = new Date().toISOString().slice(0, 10);
  const listed = found ? found.map(id => data.entries.find(e => e.id === id)).filter(Boolean) : data.entries;

  return (
    <div className="p-6 space-y-5 max-w-5xl">
      {editing && <EntryModal entry={editing.id ? editing : null} categories={categories} originals={data.entries.filter(e => !e.translation_of)} approval={data.approval} canApprove={data.canApprove} onClose={() => { setEditing(null); load(); }} onSave={save} />}

      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-ink-1">FAQ et base de connaissances</h1>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={toggleEnabled} role="switch" aria-checked={data.enabled}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border ${data.enabled ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-overlay/4 text-ink-3 border-overlay/8'}`}>
              {data.enabled ? 'FAQ en MP activée' : 'FAQ en MP désactivée'}
            </button>
            <a href="/api/faq/export" download className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs text-ink-2 border border-overlay/8 hover:bg-overlay/5"><Download size={13} aria-hidden="true" /> Exporter en Markdown</a>
            <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs text-ink-2 border border-overlay/8 hover:bg-overlay/5 cursor-pointer">
              <Upload size={13} aria-hidden="true" /> Importer (.md, .zip)
              <input type="file" accept=".md,.markdown,.zip,text/markdown,application/zip" multiple onChange={importFiles} className="sr-only" />
            </label>
            <button onClick={() => setEditing({})} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-white bg-primary hover:bg-primary-light">
              <Plus size={13} /> Nouvel article
            </button>
          </div>
        )}
      </div>

      {data.entries.length > 0 && (
        <form onSubmit={search} role="search" className="flex flex-wrap gap-2 items-center">
          <input type="search" value={query} maxLength={200} onChange={e => { setQuery(e.target.value); if (!e.target.value) setFound(null); }} placeholder="Chercher un article" aria-label="Chercher un article" className={`${input} flex-1 min-w-48`} />
          <button type="submit" className="px-3 py-2 rounded-xl text-xs text-ink-2 border border-overlay/8 hover:bg-overlay/5 shrink-0">Chercher</button>
          {found && <button type="button" onClick={clearSearch} className="px-3 py-2 rounded-xl text-xs text-ink-3 hover:text-ink-1 shrink-0">Tout afficher</button>}
          {found && <p role="status" className="w-full text-xs text-ink-3">{`${listed.length} article(s) trouvé(s)`}</p>}
        </form>
      )}

      {/* A search shows its results alone, at the top */}
      {!found && <>
      <div className="grid grid-cols-3 gap-3">
        {[['Articles actifs', data.entries.filter(e => e.active).length], ['Réponses proposées', shown], ['Questions résolues sans ticket', `${solved}${shown ? ` (${Math.round((solved / shown) * 100)} %)` : ''}`]].map(([label, value]) => (
          <div key={label} className="bg-overlay/3 rounded-2xl border border-overlay/6 p-4">
            <p className="text-[11px] text-ink-4">{label}</p>
            <p className="text-2xl font-bold text-ink-1 tabular-nums mt-1">{value}</p>
          </div>
        ))}
      </div>

      <details className="bg-overlay/3 rounded-2xl border border-overlay/6 p-4" open>
        <summary className="text-sm font-semibold text-ink-1 cursor-pointer">Arborescence</summary>
        <div className="mt-3"><KbTree canEdit={canManage} onChange={load} onOpenArticle={id => { const e = data.entries.find(x => x.id === id); if (e && canManage) setEditing(e); }} /></div>
      </details>

      <div className="bg-overlay/3 rounded-2xl border border-overlay/6 p-4 flex items-center gap-3 flex-wrap">
        <Globe size={16} className="text-primary-light shrink-0" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-ink-1">Base de connaissances publique</p>
          <p className="text-xs text-ink-3 mt-0.5">
            {data.kbPublic ? `En ligne, lisible sans connexion : ${publicCount} article(s) public(s).` : 'Hors ligne. Une fois activée, les articles « Tout le monde » sont lisibles sans connexion et suggérés dans le widget.'}
          </p>
        </div>
        {data.kbPublic && (
          <a href={data.kbUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs text-ink-2 border border-overlay/8 hover:bg-overlay/5">
            <ExternalLink size={13} /> Ouvrir la page
          </a>
        )}
        {user?.role === 'fondateur' && (
          <button onClick={togglePublic} role="switch" aria-checked={data.kbPublic} aria-label="Base de connaissances publique"
            className={`px-3 py-2 rounded-xl text-xs font-semibold border ${data.kbPublic ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-overlay/4 text-ink-3 border-overlay/8'}`}>
            {data.kbPublic ? 'En ligne' : 'Hors ligne'}
          </button>
        )}
      </div>

      <div className="bg-overlay/3 rounded-2xl border border-overlay/6 p-4 flex items-center gap-3 flex-wrap">
        <ShieldCheck size={16} className="text-primary-light shrink-0" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-ink-1">Validation avant publication</p>
          <p className="text-xs text-ink-3 mt-0.5">{data.approval ? 'Active : un article ou une modification est publié une fois validé par un fondateur ou la permission « Valider les articles ».' : 'Désactivée : les personnes qui gèrent la base publient directement.'}</p>
        </div>
        {user?.role === 'fondateur' && (
          <button onClick={toggleApproval} role="switch" aria-checked={data.approval} aria-label="Validation avant publication"
            className={`px-3 py-2 rounded-xl text-xs font-semibold border ${data.approval ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-overlay/4 text-ink-3 border-overlay/8'}`}>
            {data.approval ? 'Active' : 'Désactivée'}
          </button>
        )}
      </div>

      {data.canApprove && toValidate.length > 0 && (
        <section className="bg-amber-500/5 rounded-2xl border border-amber-500/20 p-4 space-y-2" aria-label="À valider">
          <h2 className="text-sm font-semibold text-ink-1">{`À valider (${toValidate.length})`}</h2>
          {toValidate.map(e => (
            <div key={e.id} className="flex flex-wrap items-start gap-2 text-xs">
              <div className="flex-1 min-w-0">
                <p className="text-ink-1 font-medium">{e.pending_changes?.question || e.question}</p>
                <p className="text-ink-3">{e.pending_changes ? `Modification proposée par ${e.pending_changes.by || '—'}` : `Nouvel article de ${e.submitted_by_tag || e.created_by_tag || '—'}`}</p>
                {e.pending_changes?.answer !== undefined && <p className="text-ink-2 mt-1 whitespace-pre-wrap line-clamp-4">{e.pending_changes.answer}</p>}
              </div>
              <button type="button" onClick={() => setEditing(e)} className="px-2 py-1 rounded-lg border border-overlay/8 text-ink-2 hover:text-ink-1">Ouvrir</button>
              <button type="button" onClick={() => approve(e)} className="px-2 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 inline-flex items-center gap-1"><CheckCircle2 size={12} aria-hidden="true" /> Valider</button>
              <button type="button" onClick={() => reject(e)} className="px-2 py-1 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-500/10">Refuser</button>
            </div>
          ))}
        </section>
      )}

      <div className="bg-overlay/3 rounded-2xl border border-overlay/6 p-4 space-y-2">
        <p className="text-xs font-semibold text-ink-2 flex items-center gap-1.5"><FlaskConical size={13} /> Tester un message de membre</p>
        <div className="flex gap-2">
          <input value={sample} onChange={e => setSample(e.target.value)} onKeyDown={e => e.key === 'Enter' && runPreview()}
            placeholder="Message" className={input} />
          <button onClick={runPreview} className="px-3 py-2 rounded-xl text-xs text-ink-2 border border-overlay/8 hover:bg-overlay/5 shrink-0">Tester</button>
        </div>
        {preview && (preview.length === 0
          ? <p className="text-[11px] text-ink-4">Aucune entrée proposée</p>
          : <ul className="text-[11px] text-ink-2 space-y-0.5">{preview.map(p => <li key={p.id}>• {p.question} <span className="text-ink-4">(score {p.score})</span></li>)}</ul>)}
      </div>

      </>}

      <div className="bg-overlay/3 rounded-2xl border border-overlay/6 overflow-hidden">
        {data.entries.length === 0 ? (
          <div className="py-14 text-center text-sm text-ink-4 flex flex-col items-center gap-2">
            <HelpCircle size={20} /> Aucun article pour l'instant
          </div>
        ) : (
          <ul className="divide-y divide-overlay/5">
            {listed.map(e => (
              <li key={e.id} className={`px-5 py-4 flex flex-wrap sm:flex-nowrap gap-x-4 gap-y-2 ${e.active ? '' : 'opacity-60'}`}>
                <div className="flex-1 min-w-48 sm:min-w-0">
                  <p className="text-sm font-semibold text-ink-1 flex items-center gap-2 flex-wrap">
                    {e.question}
                    {e.status === 'draft' && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md text-amber-300 border border-amber-500/30">Brouillon</span>}
                    {e.status === 'review' && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md text-amber-300 border border-amber-500/30">En relecture</span>}
                    {e.pending_changes && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md text-amber-300 border border-amber-500/30">Modification en attente</span>}
                    {e.review_at && String(e.review_at).slice(0, 10) <= today && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md text-red-300 border border-red-500/30">À relire</span>}
                    {e.lang && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md text-ink-3 border border-overlay/10">{e.lang.toUpperCase()}</span>}
                    {['staff', 'team', 'organization', 'grades'].includes(e.visibility) && <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md text-ink-3 border border-overlay/10">{{ staff: 'Staff', team: 'Équipe', organization: 'Organisation', grades: 'Grades' }[e.visibility]}</span>}
                    {(e.helpful_yes > 0 || e.helpful_no > 0) && <span className="text-[10px] text-ink-4">{`👍 ${e.helpful_yes} · 👎 ${e.helpful_no}`}</span>}
                    {e.visibility === 'public'
                      ? <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md text-sky-300 border border-sky-500/30"><Globe size={10} aria-hidden="true" /> Public</span>
                      : <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-overlay/5 text-ink-3 border border-overlay/8"><Lock size={10} aria-hidden="true" /> Membres</span>}
                    {e.category && <span className="text-[10px] text-ink-3">{e.category}</span>}
                  </p>
                  <p className="text-xs text-ink-3 mt-1 line-clamp-2 whitespace-pre-wrap">{e.answer}</p>
                  <p className="text-[10px] text-ink-4 mt-1.5">
                    {e.keywords ? `Mots-clés : ${e.keywords} · ` : ''}proposée {e.shown_count} fois · a résolu {e.solved_count} question(s){e.visibility === 'public' ? ` · lue ${e.view_count} fois` : ''}
                    {!e.active && ' · désactivée'}
                  </p>
                  {(e.owner_tag || e.source_ticket_id) && <p className="text-[10px] text-ink-3 mt-0.5">{e.owner_tag && <span>{`Responsable : ${e.owner_tag}`}</span>}{e.owner_tag && e.source_ticket_id && ' · '}{e.source_ticket_id && <a href={`/tickets/${e.source_ticket_id}`} className="text-primary-light hover:underline">{`Écrit depuis le ticket #${e.source_ticket_id}`}</a>}</p>}
                </div>
                {canManage && (
                  <div className="flex flex-wrap items-start gap-1 sm:shrink-0">
                    <button onClick={() => toggleEntry(e)} className="px-2 py-1 rounded-lg text-[11px] text-ink-3 hover:text-ink-1 hover:bg-overlay/5">
                      {e.active ? 'Désactiver' : 'Activer'}
                    </button>
                    {e.review_at && String(e.review_at).slice(0, 10) <= today && <button onClick={() => reviewed(e)} className="px-2 py-1 rounded-lg text-[11px] text-ink-3 hover:text-ink-1 hover:bg-overlay/5">Marquer comme relu</button>}
                    <a href={`/api/faq/${e.id}/markdown`} download title="Télécharger en Markdown" aria-label={`Télécharger « ${e.question} » en Markdown`} className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/5"><Download size={13} /></a>
                    <button onClick={() => setEditing(e)} title="Modifier" className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/5"><Pencil size={13} /></button>
                    <button onClick={() => remove(e)} title="Supprimer" className="p-1.5 rounded-lg text-ink-3 hover:text-red-400 hover:bg-red-400/10"><Trash2 size={13} /></button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {!found && <Insights />}
    </div>
  );
}

// What readers say and look for (v5.6): comments, most useful, searches without results, to review
function Insights() {
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/faq/insights').then(r => setD(r.data && Array.isArray(r.data.misses) ? r.data : null)).catch(() => setD(null)); }, []);
  if (!d) return null;
  const box = 'bg-overlay/3 rounded-2xl border border-overlay/6 p-4 space-y-1.5';
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <section className={box}><h2 className="text-sm font-semibold text-ink-1">Recherches sans résultat</h2>
        {d.misses.length ? d.misses.map(m => <p key={m.query} className="text-xs text-ink-2 flex justify-between gap-2"><span className="truncate">{m.query}</span><span className="text-ink-4 tabular-nums">{m.misses}</span></p>)
          : <p className="text-xs text-ink-4">Rien pour l'instant.</p>}</section>
      <section className={box}><h2 className="text-sm font-semibold text-ink-1">Avis des lecteurs</h2>
        {d.feedback.length ? d.feedback.map(f => <p key={f.id} className="text-xs text-ink-2"><span aria-hidden="true">{f.helpful ? '👍' : '👎'}</span> <span className="text-ink-4">{f.question} :</span> {f.comment}</p>)
          : <p className="text-xs text-ink-4">Aucun commentaire.</p>}</section>
      {d.review.length > 0 && <section className={box}><h2 className="text-sm font-semibold text-ink-1">À relire ou bientôt expirés</h2>
        {d.review.map(a => <p key={a.id} className="text-xs text-ink-2">{a.question}</p>)}</section>}
    </div>
  );
}
