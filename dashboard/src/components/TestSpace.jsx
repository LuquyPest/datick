import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, FlaskConical, Loader2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import { confirmToast } from '../utils/confirmToast';
import { fmtDate } from '../utils/format';
import { FIELD_LABELS, useFormatter } from './ConfigHistory';

// Réglages → Espace d'essai (v13, utils/testSpace.js): a copy of the settings to try things out, and
// the changes made there, to bring back one by one.
export const SECTION = {
  config: 'Réglages', grades: 'Grades', tags: 'Tags', forms: 'Formulaires', panels: 'Panels', fields: 'Champs personnalisés', faq: 'Base de connaissances',
  templates: 'Modèles de réponse', procedures: 'Procédures', subjectRules: 'Règles par sujet', stages: 'Statuts', rules: 'Règles', skills: 'Compétences',
  subjectSkills: 'Compétences par sujet', slaPolicies: 'Objectifs SLA', services: 'Catalogue de services', taskTemplates: 'Modèles de tâches', teams: 'Équipes', objectTypes: 'Types d\'objets', homePages: 'Page d\'accueil des clients',
};
export const KIND = { added: ['Nouveau', 'bg-emerald-500/10 text-emerald-400'], changed: ['Modifié', 'bg-sky-500/10 text-sky-400'], removed: ['Supprimé', 'bg-red-500/10 text-red-400'] };
const BLOCKED = {
  removed: 'Rien n\'est supprimé dans l\'espace réel : à supprimer à la main.',
  people: 'Cette règle nomme des personnes de l\'espace : à reporter à la main.',
};
const BTN = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold disabled:opacity-50';

export function useSwitchSpace() {
  const [going, setGoing] = useState(false);
  const go = async (guildId, to) => {
    setGoing(true);
    try { await api.post('/auth/select-guild', { guildId }); window.location.href = to; }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setGoing(false); }
  };
  return [go, going];
}

// Above every page while one is in a test space
export function TestSpaceBanner() {
  const { user } = useAuth();
  const [go, going] = useSwitchSpace();
  if (!user?.testOf) return null;
  return (
    <div role="status" className="mx-4 sm:mx-6 mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-2.5 text-xs text-ink-1">
      <FlaskConical size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
      <strong>Espace d'essai</strong>
      <span className="text-ink-2">Change les réglages et ouvre des tickets sans risque : aucun message n'est envoyé.</span>
      <button type="button" disabled={going} onClick={() => go(user.testOf, '/reglages/essai')} className="ml-auto underline text-ink-2 hover:text-ink-1 disabled:opacity-50">Revenir à l'espace réel et comparer</button>
    </div>
  );
}

export default function TestSpace({ channels = [], categories = [], roles = [], grades = [], onApplied }) {
  const { user } = useAuth();
  const [space, setSpace] = useState(undefined);
  const [items, setItems] = useState(null);
  const [chosen, setChosen] = useState(() => new Set());
  const [busy, setBusy] = useState(null);
  const [go, going] = useSwitchSpace();
  const fmt = useFormatter({ channels, categories, roles, grades });

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/test-space');
      setSpace(data.space);
      if (!data.space) return setItems(null);
      const list = (await api.get('/test-space/changes')).data.items;
      setItems(list);
      setChosen(new Set(list.filter(i => !i.blocked && !i.conflict).map(i => i.id)));
    } catch (err) { setSpace(s => s || null); setItems([]); toast.error(err.response?.data?.error || 'Erreur'); }
  }, []);
  useEffect(() => { if (!user?.testOf) load(); }, [load, user?.testOf]);

  const act = async (name, fn) => {
    setBusy(name);
    try { await fn(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(null);
  };
  const create = () => act('create', async () => { await api.post('/test-space', {}, { timeout: 0 }); toast.success('Espace d\'essai créé'); await load(); });
  const remove = async () => {
    if (!await confirmToast('Supprimer l\'espace d\'essai ? Ses tickets et les changements non appliqués sont perdus.')) return;
    act('remove', async () => { await api.delete('/test-space'); toast.success('Espace d\'essai supprimé'); await load(); });
  };
  const apply = async () => {
    if (!await confirmToast(`Appliquer ${chosen.size} changement(s) à l'espace réel ?`)) return;
    act('apply', async () => {
      const { data } = await api.post('/test-space/apply', { items: [...chosen] }, { timeout: 0 });
      if (data.applied) toast.success(`${data.applied} changement(s) appliqué(s)`);
      if (data.left.length) toast.error(`${data.left.length} changement(s) n'ont pas pu être repris en entier : vérifie-les dans la liste`, { duration: 9000 });
      await load();
      onApplied?.();
    });
  };
  const toggle = id => setChosen(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  if (user?.testOf) return <p className="text-sm text-ink-2">Tu es dans l'espace d'essai. Reviens dans l'espace réel pour comparer et appliquer tes changements.</p>;
  if (space === undefined) return <div className="h-16 rounded-xl bg-overlay/2.5 animate-pulse" />;
  if (!space) {
    return (
      <div className="space-y-3">
        <ul className="list-disc pl-5 space-y-1 text-sm text-ink-2">
          <li>Datick copie tes réglages dans un espace à part, sans tes tickets ni tes contacts.</li>
          <li>Tu y changes ce que tu veux et tu y ouvres des tickets : aucun message n'est envoyé.</li>
          <li>Tu choisis ensuite les changements à appliquer ici.</li>
        </ul>
        <button type="button" onClick={create} disabled={!!busy} className={`${BTN} bg-primary text-white`}>
          {busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <FlaskConical size={13} aria-hidden="true" />}Créer l'espace d'essai
        </button>
      </div>
    );
  }
  const sections = [...new Set((items || []).map(i => i.section))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-1 font-medium">{space.name}</span>
        <span className="text-xs text-ink-3">{`Créé le ${fmtDate(space.createdAt)}`}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          <button type="button" onClick={() => go(space.id, '/')} disabled={going || !!busy} className={`${BTN} bg-primary text-white`}>Entrer dans l'espace d'essai<ArrowRight size={13} aria-hidden="true" /></button>
          <button type="button" onClick={remove} disabled={going || !!busy} className={`${BTN} text-red-400 border border-red-500/25 hover:bg-red-500/10`}><Trash2 size={13} aria-hidden="true" />Supprimer</button>
        </span>
      </div>
      {!items ? <div className="h-16 rounded-xl bg-overlay/2.5 animate-pulse" /> : !items.length ? <p className="text-sm text-ink-3">Aucun changement par rapport à l'espace réel.</p> : (
        <>
          <h4 className="text-sm font-semibold text-ink-1">{`${items.length} changement(s) dans l'espace d'essai`}</h4>
          {sections.map(section => (
            <fieldset key={section} className="rounded-xl border border-overlay/8 p-3">
              <legend className="px-1.5 text-xs font-semibold text-ink-2">{SECTION[section] || section}</legend>
              <ul className="space-y-2">
                {items.filter(i => i.section === section).map(i => (
                  <li key={i.id}>
                    <label className={`flex items-start gap-2.5 text-sm ${i.blocked ? '' : 'cursor-pointer'}`}>
                      <input type="checkbox" className="mt-1" checked={chosen.has(i.id)} disabled={!!i.blocked || !!busy} onChange={() => toggle(i.id)} />
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-ink-1 break-words" translate={section === 'config' ? undefined : 'no'}>{section === 'config' ? FIELD_LABELS[i.name] || i.name : i.name}</span>
                          <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${KIND[i.kind][1]}`}>{KIND[i.kind][0]}</span>
                        </span>
                        {section === 'config' && (
                          <span className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="text-ink-3 line-through break-all">{fmt(i.name, i.before)}</span><ArrowRight size={11} className="text-ink-4 shrink-0" aria-hidden="true" /><span className="text-ink-1 break-all">{fmt(i.name, i.after)}</span>
                          </span>
                        )}
                        {i.blocked && <span className="block text-xs text-ink-3">{BLOCKED[i.blocked]}</span>}
                        {i.conflict && !i.blocked && <span className="flex items-center gap-1.5 text-xs text-amber-400"><AlertTriangle size={12} className="shrink-0" aria-hidden="true" />Aussi modifié dans l'espace réel depuis la copie : l'appliquer remplace cette version.</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
          <button type="button" onClick={apply} disabled={!chosen.size || !!busy} className={`${BTN} bg-primary text-white`}>
            {busy === 'apply' && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}{`Appliquer à l'espace réel (${chosen.size})`}
          </button>
        </>
      )}
      <p className="text-xs text-ink-3">Restent propres à chaque espace : salons et rôles Discord, webhooks, clés API, portail, adresses IP, double authentification, calendriers.</p>
    </div>
  );
}
