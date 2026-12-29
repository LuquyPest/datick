import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../api';
import { getLang } from '../i18n';

// What the visitor sees (v23.2): the page written by the server with the texts being typed, and the
// button as it stands on the site. Nothing runs in it, nothing is saved.
export default function WidgetPreview({ look, calendarId, states, button }) {
  const lang = getLang(), [state, setState] = useState(states[0][0]), [html, setHtml] = useState(null), key = JSON.stringify(look);
  useEffect(() => {
    let on = true;
    const wait = setTimeout(() => api.post('/widget-settings/preview', { look, calendarId, state, lang }).then(r => on && setHtml(r.data.html || false)).catch(() => on && setHtml(h => h || false)), 300);
    return () => { on = false; clearTimeout(wait); };
  }, [key, calendarId, state, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section aria-label="Aperçu du widget" className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Ce que voit le visiteur">
        {states.map(([v, label]) => <button key={v} type="button" aria-pressed={state === v} onClick={() => setState(v)} className={`min-h-7 rounded-md border px-2.5 py-1 text-xs ${state === v ? 'border-primary/40 bg-primary/15 text-primary-light' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>)}
      </div>
      <div className="space-y-2 rounded-xl border border-overlay/8 bg-overlay/3 p-3">
        <div className="relative h-96 overflow-hidden rounded-lg bg-white">
          {html ? <iframe title="Aperçu du widget" sandbox="" srcDoc={html} className="h-full w-full" /> : <p role="status" className="flex h-full items-center justify-center p-4 text-center text-xs text-gray-700">{html === false ? 'Aperçu impossible pour l\'instant.' : <Loader2 size={16} className="animate-spin" aria-label="Chargement" />}</p>}
        </div>
        <p className={`flex ${look.side === 'left' ? 'justify-start' : 'justify-end'}`}><span data-widget-button className="max-w-full wrap-anywhere rounded-full px-4 py-2.5 text-sm font-semibold" style={{ background: button.color, color: button.ink }}>{look.label ? <span translate="no">{look.label}</span> : <span translate="no">Support</span>}</span></p>
      </div>
      <p className="text-xs text-ink-3">Exemple, avec tes réglages en cours. Rien n'est enregistré ni envoyé.</p>
    </section>
  );
}
