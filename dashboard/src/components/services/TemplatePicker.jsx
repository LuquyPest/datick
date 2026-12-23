import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, FileText, Plus, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { translateText } from '../../i18n';
import { RELEASE_STATUS, RISK } from '../../utils/changeLabels';
import { TEMPLATES } from '../../utils/serviceTemplates';
import { askText } from '../../utils/ask';
import { SECONDARY } from '../RecordPage';

// v19.5: at the top of the form of a new record, where to start from: nothing, a start of Datick, or one
// of the space. « ?modele=… » in the address chooses it (page of the templates).
//   onPick(values) — {} for « De zéro »
export default function TemplatePicker({ kind, onPick }) {
  const [params] = useSearchParams();
  const [own, setOwn] = useState([]);
  const [on, setOn] = useState('');
  const asked = useRef(params.get('modele') || '');
  const pick = (key, values) => { asked.current = ''; setOn(key); onPick(values); };
  useEffect(() => {
    const first = TEMPLATES[kind].find(x => x.id === asked.current);
    if (first) pick(first.id, first.make(translateText));
    let live = true;
    api.get('/services/templates').then(r => {
      if (!live) return;
      const list = (r.data?.templates || []).filter(x => x.kind === kind);
      setOwn(list);
      const mine = list.find(x => `e${x.id}` === asked.current);
      if (mine) pick(`e${mine.id}`, mine.data);
    }).catch(() => {});
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const cls = active => `flex flex-col justify-start text-left rounded-xl border px-3 py-2 text-xs ${active ? 'border-primary/50 bg-primary/8' : 'border-overlay/8 hover:border-overlay/20'}`;
  const card = (key, Icon, title, text, values, mine) => (
    <button key={key} type="button" aria-pressed={on === key} onClick={() => pick(key, values())} className={cls(on === key)}>
      <span className="flex items-center gap-1.5 font-semibold text-ink-1">{on === key ? <Check size={12} aria-hidden="true" className="text-primary-light" /> : <Icon size={12} aria-hidden="true" className="text-ink-3" />}<span translate={mine ? 'no' : undefined}>{title}</span></span>
      <span className="mt-0.5 block text-ink-3">{text}</span>
    </button>
  );
  return (
    <div role="group" aria-label="Partir d'un modèle" className="space-y-1.5">
      <p className="text-xs font-medium text-ink-2">Partir d'un modèle</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {card('', Plus, 'De zéro', 'Tout est à écrire.', () => ({}))}
        {TEMPLATES[kind].map(x => card(x.id, Sparkles, x.title, x.text, () => x.make(translateText)))}
        {own.map(x => card(`e${x.id}`, FileText, x.name, 'Modèle de l\'espace', () => x.data, true))}
      </div>
    </div>
  );
}

// What the start adds beyond the fields of the form, read before creating
const PLANS = [['description', 'Description'], ['symptoms', 'Symptômes'], ['workaround', 'Contournement'], ['impact', 'Impact'], ['risks', 'Risques'], ['deployPlan', 'Plan de déploiement'], ['rollbackPlan', 'Plan de retour arrière']];
export function TemplateContent({ values, hide = [] }) {
  const texts = PLANS.filter(([k]) => values[k] && !hide.includes(k)), tasks = values.tasks || [], steps = values.steps || [];
  if (!texts.length && !tasks.length && !steps.length) return null;
  return (
    <details open className="rounded-xl border border-overlay/8 p-3 text-xs">
      <summary className="cursor-pointer font-medium text-ink-2 hover:text-ink-1">Ce que le modèle ajoute à la fiche</summary>
      <dl className="mt-2 space-y-2">
        {values.risk && <div><dt className="text-ink-3">Niveau de risque</dt><dd className="text-ink-1">{RISK[values.risk]}</dd></div>}
        {texts.map(([k, l]) => <div key={k}><dt className="text-ink-3">{l}</dt><dd className="text-ink-1 whitespace-pre-wrap" translate="no">{values[k]}</dd></div>)}
        {tasks.length > 0 && <div><dt className="text-ink-3">Tâches</dt><dd className="text-ink-1"><ul className="list-disc pl-4" translate="no">{tasks.map((x, i) => <li key={i}>{x}</li>)}</ul></dd></div>}
        {steps.length > 0 && <div><dt className="text-ink-3">Points à vérifier</dt><dd className="text-ink-1"><ul className="list-disc pl-4">{steps.map((x, i) => <li key={i}><span className="text-ink-3">{RELEASE_STATUS[x.stage]}</span> · <span translate="no">{x.title}</span></li>)}</ul></dd></div>}
      </dl>
      <p className="mt-2 text-ink-3">Tout se modifie ensuite sur la fiche.</p>
    </details>
  );
}

// On a record, with « Paramètres »: keeps it as a start for the next ones
export function KeepAsTemplate({ kind, id, name }) {
  const keep = async () => {
    const as = await askText('Nom du modèle', name.slice(0, 120));
    if (!as?.trim()) return;
    try { await api.post('/services/templates', { kind, id: Number(id), name: as.trim() }); toast.success('Modèle enregistré : il est proposé à chaque nouvelle fiche'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  return <div className="pt-3 border-t border-overlay/6"><button type="button" onClick={keep} className={SECONDARY}><FileText size={12} aria-hidden="true" />En faire un modèle</button></div>;
}
