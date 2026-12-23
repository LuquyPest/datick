import React from 'react';
import { Link } from 'react-router-dom';
import { Check, FileUp, Plus, Radio } from 'lucide-react';
import ReadyTypes from './ReadyTypes';

// An empty inventory (v19.4): what to do first, then three ways to fill it
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4 sm:p-5';
function Step({ n, title, done, children }) {
  return (
    <li className={`${CARD} space-y-3`}>
      <h2 className="flex items-center gap-2.5 text-sm font-semibold text-ink-1">
        <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs ${done ? 'bg-emerald-500/15 text-emerald-400' : 'bg-primary/15 text-primary-light'}`} aria-hidden="true">{done ? <Check size={13} /> : n}</span>
        <span>{title}</span>{done && <span className="text-xs font-normal text-emerald-400">Fait</span>}
      </h2>
      {children}
    </li>
  );
}
const WAY = 'flex h-full w-full items-start gap-3 rounded-xl border border-overlay/8 p-3 text-left hover:border-overlay/20 hover:bg-overlay/3';
const Way = ({ icon: Icon, title, text }) => <><Icon size={17} className="mt-0.5 shrink-0 text-primary-light" aria-hidden="true" /><span className="min-w-0"><span className="block text-sm font-medium text-ink-1">{title}</span><span className="block text-xs text-ink-3">{text}</span></span></>;

export default function Start({ types, onTypes, canTypes, canWrite, onNew }) {
  const ready = types.length > 0;
  return (
    <div className="max-w-4xl space-y-4">
      <p className="text-sm text-ink-3">Le parc est vide. Deux étapes suffisent : dire ce que tu suis, puis le remplir.</p>
      <ol className="space-y-4">
        <Step n={1} title="Ce que tu suis" done={ready}>
          {ready && <p className="flex flex-wrap gap-1.5">{types.map(t => <span key={t.id} translate="no" className="rounded-lg border border-overlay/8 px-2 py-1 text-xs text-ink-2">{`${t.icon ? `${t.icon} ` : ''}${t.name}`}</span>)}</p>}
          {canTypes ? (ready ? <Link to="/parc?vue=types" className="inline-block py-1 text-xs text-primary-light hover:underline">Ajouter ou modifier des types</Link>
            : <><ReadyTypes types={types} onAdded={onTypes} /><p className="text-xs text-ink-3"><span>Rien ne correspond ?</span> <Link to="/parc?vue=types&nouveau=1" className="text-primary-light underline">Créer un type à toi</Link></p></>)
            : !ready && <p className="text-xs text-ink-3">Un fondateur, ou une personne avec la permission « Paramètres », choisit les types.</p>}
        </Step>
        <Step n={2} title="Remplir le parc">
          {!ready ? <p className="text-xs text-ink-3">Une fois les types choisis : un fichier, une source automatique, ou un élément à la fois.</p>
            : canWrite ? (
              <ul className="grid gap-2 sm:grid-cols-3">
                <li><Link to="/parc?vue=csv" className={WAY}><Way icon={FileUp} title="Importer un fichier" text="Un tableau que tu as déjà, vu ligne par ligne avant d'écrire." /></Link></li>
                {canTypes && <li><Link to="/parc?vue=sources" className={WAY}><Way icon={Radio} title="Brancher une source" text="Microsoft Intune ou l'agent GLPI : le parc se tient à jour tout seul." /></Link></li>}
                <li><button type="button" onClick={onNew} className={WAY}><Way icon={Plus} title="Ajouter à la main" text="Un premier élément, pour voir sa fiche." /></button></li>
              </ul>
            ) : <p className="text-xs text-ink-3">La permission « Répondre » permet d'ajouter des éléments.</p>}
        </Step>
      </ol>
    </div>
  );
}
