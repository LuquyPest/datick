import React, { useCallback, useEffect, useState } from 'react';
import { Globe, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { useAuth } from '../../App';
import { ask, askText } from '../../utils/ask';

// Shared by the pages of the knowledge base (v15.5): the list, an article, its editor.
export const VISIBILITY = [['members', 'Les membres connectés'], ['public', 'Tout le monde (base publique)'], ['organization', 'Une organisation'], ['staff', 'Le staff seulement'], ['team', 'Une équipe du staff'], ['grades', 'Certains grades du staff']].map(([value, label]) => ({ value, label }));
export const SHORT_VISIBILITY = { members: 'Membres', public: 'Public', organization: 'Organisation', staff: 'Staff', team: 'Équipe', grades: 'Grades' };
export const LANG_CODES = ['fr', 'en', 'es', 'de', 'it', 'pt'];
export const LANG_LABELS = { fr: 'Français', en: 'Anglais', es: 'Espagnol', de: 'Allemand', it: 'Italien', pt: 'Portugais' };
export const NO_CATEGORY = '-';
export const SEP = ' › ';

export const day = v => (v ? String(v).slice(0, 10) : '');
const today = () => new Date().toISOString().slice(0, 10);
export const isDue = e => !!e.review_at && day(e.review_at) <= today();
export const isExpired = e => !!e.expires_at && day(e.expires_at) <= today();
export const waits = e => e.status === 'review' || !!e.pending_changes;
export const updatedAt = e => e.updated_at || e.created_at || null;

// v19.3: judged of little use once a few readers have said so (one unhappy reader is not a verdict)
export const POOR_VOTES = 3;
export const votesOf = e => (e.helpful_yes || 0) + (e.helpful_no || 0);
export const usefulOf = e => (votesOf(e) ? Math.round((e.helpful_yes / votesOf(e)) * 100) : null);
export const isPoor = e => votesOf(e) >= POOR_VOTES && usefulOf(e) < 50;
// What the server found wrong (utils/kbAdmin.js): what to say
export const PROBLEMS = {
  target: 'Les personnes choisies n\'existent plus : aucun lecteur ne le voit.', owner: 'Son responsable n\'est plus dans l\'équipe.',
  link: 'Un lien mène à un article que ses lecteurs ne peuvent pas ouvrir.', image: 'Une image n\'existe plus.', translation: 'L\'article original a changé depuis cette traduction.',
};
export const problemsOf = e => (e.problems || []).map(p => PROBLEMS[p]).filter(Boolean);

// One state per article: what readers get
const STATES = { draft: ['Brouillon', 'text-amber-300 border-amber-500/30'], review: ['En relecture', 'text-amber-300 border-amber-500/30'], off: ['Désactivé', 'text-ink-3 border-overlay/15'], expired: ['Expiré', 'text-red-300 border-red-500/30'], published: ['Publié', 'text-emerald-300 border-emerald-500/30'] };
export const STATE_OPTIONS = Object.entries(STATES).map(([value, [label]]) => ({ value, label }));
export const stateOf = e => (e.status === 'draft' || e.status === 'review' ? e.status : !e.active ? 'off' : isExpired(e) ? 'expired' : 'published');
export const stateName = e => STATES[stateOf(e)][0];

const PILL = 'inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md border whitespace-nowrap';
export const StateBadge = ({ entry }) => { const [label, look] = STATES[stateOf(entry)]; return <span className={`${PILL} ${look}`}>{label}</span>; };
export const PendingBadge = ({ entry }) => (entry.pending_changes ? <span className={`${PILL} text-amber-300 border-amber-500/30`}>Modification en attente</span> : null);
export const DraftBadge = () => <span className={`${PILL} text-amber-300 border-amber-500/30`}>Brouillon à publier</span>;
export const DueBadge = ({ entry }) => (isDue(entry) ? <span className={`${PILL} text-red-300 border-red-500/30`}>À relire</span> : null);
export const VisibilityBadge = ({ entry }) => { const pub = entry.visibility === 'public', Icon = pub ? Globe : Lock; return <span className={`${PILL} ${pub ? 'text-sky-300 border-sky-500/30' : 'text-ink-3 border-overlay/10'}`}><Icon size={10} aria-hidden="true" />{SHORT_VISIBILITY[entry.visibility] || entry.visibility}</span>; };

export const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };
// What was saved, or sent to be validated (utils/kbAccess.js)
export const savedToast = (saved, before) => toast.success(saved?.status === 'review' || (saved?.pending_changes && saved.pending_changes.at !== before?.pending_changes?.at) ? 'Envoyé pour validation' : 'Article enregistré');

const rows = r => (Array.isArray(r.data) ? r.data : []);
// The whole base, as this person reads it: { data, reload, canManage }
export function useKb() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  // v19.3: with what the server knows of each (problems, reads, comments to handle)
  const reload = useCallback(() => Promise.all([api.get('/faq'), api.get('/faq/overview').catch(() => null)]).then(([r, o]) => {
    const more = new Map((Array.isArray(o?.data?.articles) ? o.data.articles : []).map(a => [a.id, a]));
    const d = { ...r.data, searches: Number(o?.data?.searches) || 0, entries: (r.data.entries || []).map(e => ({ status: 'published', problems: [], reads: 0, comments: 0, ...more.get(e.id), ...e })) };
    setData(d); return d;
  }).catch(err => { failed(err); return null; }), []);
  useEffect(() => { reload(); }, [reload]);
  return { data, reload, user, canManage: user?.role === 'fondateur' || !!user?.permissions?.includes('manage_settings') };
}
// The choices of the properties, for the people who change them
export function useKbChoices(enabled) {
  const [c, setC] = useState({ orgs: [], teams: [], grades: [], staff: [] });
  useEffect(() => {
    if (!enabled) return;
    for (const [k, url] of [['orgs', '/organizations'], ['teams', '/teams'], ['grades', '/grades'], ['staff', '/tickets/staff']]) api.get(url).then(r => setC(x => ({ ...x, [k]: rows(r) }))).catch(() => {});
  }, [enabled]);
  return c;
}
// Publishing from the list or the page of an article what waits in its draft
export const publishDraft = e => api.patch(`/faq/${e.id}`, { ...e.draft, fromDraft: true });
export const confirmDrop = () => ask('Abandonner ce brouillon ? Le texte publié ne change pas.', 'Abandonner');
export const markSearch = (query, state, articleId) => api.patch('/faq/insights/searches', { query, state, ...(articleId ? { articleId } : {}) });
export const categoriesOf = entries => [...new Set(entries.map(e => e.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));

export async function askReject() {
  const comment = await askText('Pourquoi ? (renvoyé à son auteur)');
  return comment?.trim() || null;
}
