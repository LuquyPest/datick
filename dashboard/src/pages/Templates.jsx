import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, MessageSquareText, Plus } from 'lucide-react';
import api from '../api';
import { useAuth } from '../App';
import DataList, { eachRow } from '../components/DataList';
import { PRIMARY } from '../components/RecordPage';
import { STARTS } from '../data/templateStarts';
import { ask } from '../utils/ask';

// « Modèles de réponse » (v20): the replies ready to use, and the macros that also act on the ticket. Each
// one has its page (TemplatePage.jsx), where it is tried on a ticket before it is used
export const SCOPE = { personal: 'Pour moi', shared: 'Pour tout le staff', instance: 'Tous les espaces' };
const COLUMNS = [
  { id: 'name', label: 'Modèle', text: t => t.name },
  { id: 'content', label: 'Texte', text: t => t.content, sort: false, render: t => <span translate="no" className="block max-w-[min(20rem,55vw)] truncate text-ink-3">{t.content}</span> },
  { id: 'subject', label: 'Sujet', text: t => t.subject || '', render: t => (t.subject ? <span translate="no">{t.subject}</span> : <span className="text-ink-3">Tous les tickets</span>) },
  { id: 'actions', label: 'Actions', text: t => (t.actions ? 'Macro' : ''), render: t => (t.actions ? <span className="px-2 py-0.5 rounded-full text-[11px] bg-amber-500/10 text-amber-300">Macro</span> : <span className="text-ink-3">Texte seul</span>) },
  { id: 'scope', label: 'Pour qui', text: t => SCOPE[t.scope] },
  { id: 'uses', label: 'Utilisations', text: t => String(t.use_count || 0), sort: t => Number(t.use_count) || 0 },
  { id: 'author', label: 'Écrit par', text: t => t.created_by_tag || '', off: true, render: t => <span translate="no">{t.created_by_tag}</span> },
];
const FILTERS = [
  { id: 'pour', label: 'Pour qui', options: Object.entries(SCOPE).map(([value, label]) => ({ value, label })), match: (t, v) => t.scope === v },
  { id: 'actions', label: 'Actions', options: [{ value: 'macro', label: 'Macro' }, { value: 'texte', label: 'Texte seul' }], match: (t, v) => !!t.actions === (v === 'macro') },
];

export default function Templates() {
  const { user } = useAuth();
  const [list, setList] = useState(null);
  const load = useCallback(() => api.get('/templates').then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList(false)), []);
  useEffect(() => { load(); }, [load]);
  if (list === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const remove = async rows => {
    if (!await ask(`Supprimer ${rows.length} modèle(s) ?`)) return;
    await eachRow(rows, t => api.delete(`/templates/${t.id}`)); load();
  };
  // « Tous les espaces » only means something with several spaces
  const filters = user?.spaceMode === 'single' ? [{ ...FILTERS[0], options: FILTERS[0].options.slice(0, 2) }, FILTERS[1]] : FILTERS;
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-xl font-bold text-ink-1">Modèles de réponse</h1>
          <p className="text-sm text-ink-3 mt-0.5 max-w-3xl">Des réponses prêtes à envoyer. Une macro fait aussi avancer le ticket : statut, priorité, tag, attribution, fermeture.</p>
        </div>
        <Link to="/modeles/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau modèle</Link>
      </div>
      {list === null ? <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /> : (
        <DataList id="modeles" label="Modèles de réponse" rows={list} columns={COLUMNS} filters={filters} href={t => `/modeles/${t.id}`} searchLabel="Chercher un modèle" empty="Aucun modèle pour l'instant. Pars d'un des exemples ci-dessous."
          actions={[{ id: 'delete', label: 'Supprimer', run: remove }]} />
      )}
      <section aria-labelledby="modeles-departs" className="space-y-3">
        <h2 id="modeles-departs" className="text-sm font-semibold text-ink-1">Partir d'un exemple</h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {STARTS.map(x => (
            <li key={x.id}>
              <Link to={`/modeles/nouveau?exemple=${x.id}`} className="h-full flex gap-3.5 rounded-2xl border border-overlay/6 bg-surface-card p-4 hover:border-overlay/20">
                <MessageSquareText size={19} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
                <span><span className="block text-sm font-semibold text-ink-1">{x.title}</span>{' '}<span className="block mt-1 text-xs text-ink-3">{x.text}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
