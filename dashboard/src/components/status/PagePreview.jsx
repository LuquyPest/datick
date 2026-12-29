import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { lang } from './words';

// The public page as it would be, written by the server with what is being typed. Nothing runs in it,
// nothing is saved; it works while the page is off. seen: changes when it must be read again
export default function PagePreview({ title, maintenance, seen = 0 }) {
  const [html, setHtml] = useState(null), key = JSON.stringify([title, maintenance]);
  useEffect(() => {
    let on = true;
    const wait = setTimeout(() => api.post('/status-page/preview', { title, maintenance, lang: lang() }).then(r => on && setHtml(r.data?.html || false)).catch(() => on && setHtml(h => h || false)), 300);
    return () => { on = false; clearTimeout(wait); };
  }, [key, seen]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section aria-label="Aperçu de la page" className="space-y-1.5">
      <div className="h-96 overflow-hidden rounded-xl border border-overlay/8 bg-white">
        {html ? <iframe title="Aperçu de la page de statut" sandbox="" srcDoc={html} className="h-full w-full" /> : <p role="status" className="flex h-full items-center justify-center p-4 text-center text-xs text-gray-700">{html === false ? 'Aperçu impossible pour l\'instant.' : <Loader2 size={16} className="animate-spin" aria-label="Chargement" />}</p>}
      </div>
      <p className="text-xs text-ink-3">Ce que verra le public. Rien n'est enregistré ni envoyé.</p>
    </section>
  );
}
