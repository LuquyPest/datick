import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import api from '../../api';
import MacroPlan from '../../components/MacroPlan';

// v20: a macro was chosen: what its actions will do on this ticket once the reply leaves (tried by the
// server, utils/macroPlan.js). The cross sends the text alone
export default function MacroStrip({ ticket, template, onDrop }) {
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    let live = true;
    api.post(`/tickets/${ticket.id}/template-preview`, { templateId: template.id }).then(r => { if (live) setPlan(r.data?.actions || []); }).catch(() => { if (live) setPlan(false); });
    return () => { live = false; };
  }, [ticket.id, ticket.stage, ticket.priority, ticket.assignees?.length, template.id]);
  return (
    <section aria-label="Ce que fera la macro à l'envoi" className="mb-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs">
      <div className="flex items-start gap-2">
        <details className="flex-1 min-w-0" open>
          <summary className="cursor-pointer font-semibold text-amber-200"><span>Macro à l'envoi</span>{' : '}<span translate="no">{template.name}</span></summary>
          <div className="mt-2 max-h-40 overflow-y-auto">{plan?.length ? <MacroPlan actions={plan} /> : <p className="text-ink-3">{plan === false ? 'Les actions n\'ont pas pu être vérifiées ; elles le seront à l\'envoi.' : plan ? 'Aucune action.' : 'Chargement...'}</p>}</div>
        </details>
        <button type="button" onClick={onDrop} className="tap p-1 text-amber-200 hover:text-ink-1" aria-label="Envoyer sans les actions" title="Envoyer sans les actions"><X size={13} /></button>
      </div>
    </section>
  );
}
