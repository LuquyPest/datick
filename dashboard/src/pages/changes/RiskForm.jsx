import React, { useState } from 'react';
import { Gauge, Loader2 } from 'lucide-react';
import { Pill } from '../../components/StageTrack';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { RISK, TONES } from '../../utils/changeLabels';

// v15.4: five questions suggest a level of risk (utils/changes.js suggestRisk). The level stays the
// person's choice: it is changed at any time among the properties.
const QUESTIONS = [
  ['reach', 'Qui peut être touché ?', ['Quelques personnes', 'Un service ou une équipe', 'Tout le monde, ou des clients']],
  ['downtime', 'Quelle coupure est prévue ?', ['Aucune', 'Quelques minutes', 'Plus longue']],
  ['rollback', 'Peut-on revenir en arrière ?', ['Oui, c\'est déjà essayé', 'Oui, sans l\'avoir essayé', 'Non, ou on ne sait pas']],
  ['tested', 'A-t-il été essayé avant ?', ['Oui, dans des conditions proches', 'En partie', 'Non']],
  ['known', 'L\'équipe l\'a-t-elle déjà fait ?', ['Oui, plusieurs fois', 'Une fois', 'Jamais']],
];

export default function RiskForm({ change: c, onSave }) {
  const [a, setA] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { if (await onSave(a) !== false) setA(null); } finally { setBusy(false); } };
  return (
    <section aria-label="Niveau de risque" className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-ink-1 flex items-center gap-1.5"><Gauge size={14} aria-hidden="true" className="text-ink-3" />Niveau de risque</h2>
        <Pill tone={TONES[c.risk]}>{RISK[c.risk]}</Pill>
        {onSave && !a && <button type="button" onClick={() => setA(c.riskAnswers || {})} className={`${SECONDARY} ml-auto`}>{c.riskAnswers ? 'Revoir les réponses' : 'Évaluer en 5 questions'}</button>}
      </div>
      {c.riskSuggested && !a && (c.riskSuggested === c.risk
        ? <p className="text-xs text-ink-3">C'est le niveau proposé par le questionnaire.</p>
        : <p className="text-xs text-ink-3">Le questionnaire proposait : <span className="font-semibold text-ink-2">{RISK[c.riskSuggested]}</span></p>)}
      {a ? (
        <div className="space-y-3">
          {QUESTIONS.map(([k, q, choices]) => (
            <fieldset key={k}>
              <legend className="text-xs font-medium text-ink-2 mb-1">{q}</legend>
              <div className="flex flex-wrap gap-1.5">
                {choices.map((label, i) => (
                  <label key={label} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${a[k] === i ? 'border-primary/40 bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-2 hover:border-overlay/20'}`}>
                    <input type="radio" name={`risque-${k}`} checked={a[k] === i} onChange={() => setA(x => ({ ...x, [k]: i }))} className="accent-primary" />{label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="flex gap-1.5">
            <button type="button" onClick={save} disabled={busy || QUESTIONS.some(([k]) => a[k] === undefined)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Proposer un niveau</button>
            <button type="button" onClick={() => setA(null)} className={SECONDARY}>Annuler</button>
          </div>
        </div>
      ) : c.riskAnswers && (
        <details className="text-xs">
          <summary className="cursor-pointer text-ink-3 hover:text-ink-1">Réponses au questionnaire</summary>
          <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">{QUESTIONS.map(([k, q, choices]) => <div key={k}><dt className="text-ink-3">{q}</dt><dd className="text-ink-1">{choices[c.riskAnswers[k]]}</dd></div>)}</dl>
        </details>
      )}
    </section>
  );
}
