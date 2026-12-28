import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Plus, Sparkles } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { confirmToast } from '../../utils/confirmToast';
import { READY, written } from '../objets/readyTypes';
import ReadyTypes from '../parc/ReadyTypes';

// The types of custom objects (v13). v22.4: ready ones to tick; each has its own page (../ObjectTypePage.jsx)
const HERE = '/reglages/objets';

export default function ObjectTypes() {
  const navigate = useNavigate();
  const [types, setTypes] = useState(null);
  const [grades, setGrades] = useState([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    api.get('/objects/types').then(r => setTypes(r.data?.types || [])).catch(() => setTypes([]));
    api.get('/grades').then(r => setGrades(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);
  if (!types) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  const remove = async t => {
    if (!await confirmToast(`Supprimer le type « ${t.name} » ?`)) return;
    try { setTypes((await api.delete(`/objects/types/${t.id}`)).data.types); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const showReady = ready || !types.length;
  return (
    <div className="p-6 space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Objets personnalisés</h1>
        <p className="text-sm text-ink-3 mt-1">Ce que l'équipe suit en plus des tickets : commandes, contrats, véhicules, logements… Les ordinateurs et les logiciels ont déjà leur place dans le Parc.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => navigate(`${HERE}/nouveau`)} className={PRIMARY}><Plus size={13} aria-hidden="true" /> Nouveau type</button>
        {types.length > 0 && <button type="button" onClick={() => setReady(x => !x)} aria-expanded={showReady} className={SECONDARY}><Sparkles size={13} aria-hidden="true" />Types prêts</button>}
      </div>
      {showReady && <section aria-label="Types prêts" className="space-y-2"><ReadyTypes types={types} ready={READY} url="/objects/types" body={written} onAdded={l => { setTypes(l); setReady(false); }} /><p className="text-xs text-ink-3">Toute l'équipe voit un type ajouté ainsi. Ses champs et qui le voit se changent ensuite.</p></section>}
      <ul className="space-y-2">
        {types.map(t => (
          <li key={t.id} className="rounded-xl border border-overlay/6 bg-surface-card px-4 py-3 flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 basis-48">
              <p className="text-sm text-ink-1 wrap-anywhere" translate="no">{`${t.icon ? `${t.icon} ` : ''}${t.name}`}</p>
              <p className="text-[11px] text-ink-3">{`${t.count} objet(s) · ${t.fields.length} champ(s)`}{t.gradeIds.length > 0 && <>{' · '}<span>Réservé à</span> <span translate="no">{t.gradeIds.map(g => grades.find(x => x.id === g)?.name || `#${g}`).join(', ')}</span></>}</p>
              {t.fields.length > 0 && <p className="text-[11px] text-ink-3 wrap-anywhere" translate="no">{t.fields.map(f => f.label).join(', ')}</p>}
            </div>
            <button type="button" onClick={() => navigate(`${HERE}/${t.id}`)} aria-label={`Modifier le type « ${t.name} »`} className={SECONDARY}>Modifier</button>
            <button type="button" onClick={() => remove(t)} disabled={t.count > 0} aria-label={`Supprimer le type « ${t.name} »`} title={t.count > 0 ? 'Supprime d\'abord ses objets' : undefined} className={`${SECONDARY} hover:text-red-400`}>Supprimer</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
