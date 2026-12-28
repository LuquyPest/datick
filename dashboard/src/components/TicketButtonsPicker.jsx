import React from 'react';
import { TICKET_BUTTONS, BUTTON_EMOJI, BUTTON_HINTS, BUTTON_WORDS } from '../utils/ticketButtons';

// v23.0: the buttons under the opening message of a ticket on Discord. Three sets ready to use, each button
// at will, and the bar as the team will see it.
const SETS = [
  { id: 'all', label: 'Tout', hint: 'Les huit boutons', buttons: TICKET_BUTTONS },
  { id: 'main', label: 'L\'essentiel', hint: 'Les actions de tous les jours, le reste dans « Plus »', buttons: ['take', 'reply', 'stage', 'note', 'more'] },
  { id: 'none', label: 'Comme avant', hint: 'Fermer et Transcript seulement', buttons: [] },
];
const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));

export function ButtonsSummary({ value }) {
  const shown = value || TICKET_BUTTONS, set = SETS.find(s => same(s.buttons, shown));
  return set ? set.label : `${shown.length} bouton(s) sur ${TICKET_BUTTONS.length}`;
}

export default function TicketButtonsPicker({ value, onChange, notes = true }) {
  const shown = value || TICKET_BUTTONS;
  const flip = b => onChange(TICKET_BUTTONS.filter(x => (x === b ? !shown.includes(b) : shown.includes(x))));
  const seen = shown.filter(b => b !== 'note' || notes);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <div role="group" aria-label="Choix prêts" className="grid gap-2 sm:grid-cols-3">
          {SETS.map(s => {
            const on = same(s.buttons, shown);
            return (
              <button key={s.id} type="button" aria-pressed={on} onClick={() => onChange([...s.buttons])}
                className={`min-w-0 wrap-anywhere rounded-xl border px-3 py-2 text-left transition-colors ${on ? 'border-primary/60 bg-primary/10' : 'border-overlay/8 hover:border-primary/40'}`}>
                <span className="block text-sm font-medium text-ink-1">{s.label}</span>
                <span className="block text-xs text-ink-3">{s.hint}</span>
              </button>
            );
          })}
        </div>
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm font-medium text-ink-2">Boutons montrés</legend>
          {TICKET_BUTTONS.map(b => (
            <label key={b} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1.5 text-sm text-ink-1">
              <input type="checkbox" className="mt-0.5 shrink-0" checked={shown.includes(b)} onChange={() => flip(b)} aria-describedby={`bouton-${b}`} />
              <span className="min-w-0 wrap-anywhere">
                <span className="block">{BUTTON_WORDS[b]}</span>
                <span id={`bouton-${b}`} className="block text-xs text-ink-3">{b === 'note' && !notes ? 'Les notes internes sont désactivées : ce bouton ne s\'affiche pas.' : BUTTON_HINTS[b]}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </div>
      <div className="min-w-0 space-y-2 lg:sticky lg:top-4 lg:self-start">
        <h3 className="text-sm font-medium text-ink-2">Aperçu</h3>
        <div role="img" aria-label="Aperçu du message d'ouverture et de ses boutons" className="space-y-3 rounded-xl border border-overlay/8 bg-[#313338] p-3 text-[13px] text-[#dbdee1]">
          <div className="rounded-sm border-l-4 border-[#6366f1] bg-[#2b2d31] px-3 py-2">
            <p className="font-semibold">Où en est ce ticket</p>
            <dl className="mt-1.5 grid gap-x-4 gap-y-1.5 sm:grid-cols-3">
              {[['Statut', 'Ouvert'], ['Priorité', 'Normale'], ['Attribué à', 'Personne']].map(([k, v]) => <div key={k}><dt className="text-xs font-semibold">{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
          <div className="flex flex-wrap gap-2">
            {seen.map(b => <span key={b} className={`rounded-md px-3 py-1.5 font-medium text-white ${b === 'take' ? 'bg-[#5865f2]' : 'bg-[#4e5058]'}`}><span aria-hidden="true">{BUTTON_EMOJI[b]} </span><span>{BUTTON_WORDS[b]}</span></span>)}
            <span className="rounded-md bg-[#4e5058] px-3 py-1.5 font-medium text-white"><span aria-hidden="true">📋 </span><span>Transcript</span></span>
            <span className="rounded-md bg-[#da373c] px-3 py-1.5 font-medium text-white"><span aria-hidden="true">🔒 </span><span>Fermer le ticket</span></span>
          </div>
        </div>
        <p className="text-xs text-ink-3">Le statut, la priorité, l'attribution et le délai restent à jour, même changés depuis le dashboard. Fermer et Transcript sont toujours là. Les tickets ouverts sont remis à jour après l'enregistrement.</p>
      </div>
    </div>
  );
}
