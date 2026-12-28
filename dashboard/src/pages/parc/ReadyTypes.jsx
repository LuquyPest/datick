import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { PRIMARY } from '../../components/RecordPage';
import { translateText } from '../../i18n';
import { READY, fieldName, written } from './readyTypes';

// Ready types to tick, several at once (v19.4). onAdded gets the types of the space, up to date.
// v22.4: the custom objects have theirs (ready, url, body)
export default function ReadyTypes({ types, onAdded, ready = READY, url = '/assets/types', body = written }) {
  const [picked, setPicked] = useState([]), [busy, setBusy] = useState(false);
  const taken = new Set(types.map(t => t.name.toLowerCase()));
  const has = t => taken.has(t.name.toLowerCase()) || taken.has(translateText(t.name).toLowerCase());
  const add = async () => {
    setBusy(true);
    let last = null, done = 0;
    for (const t of ready.filter(x => picked.includes(x.name) && !has(x))) {
      try { last = (await api.post(url, body(t, translateText))).data.types; done++; } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); break; }
    }
    setBusy(false); setPicked([]);
    if (done) { toast.success(`${done} type(s) ajouté(s)`); onAdded(last); }
  };
  return (
    <div className="space-y-3">
      <ul className="grid gap-2 sm:grid-cols-2" aria-label="Types prêts à l'emploi">
        {ready.map(t => {
          const old = has(t), on = picked.includes(t.name);
          return (
            <li key={t.name}>
              <label className={`flex h-full items-start gap-3 rounded-xl border p-3 ${old ? 'border-overlay/6' : on ? 'border-primary/50 bg-primary/10 cursor-pointer' : 'border-overlay/8 hover:border-overlay/20 cursor-pointer'}`}>
                <input type="checkbox" disabled={old} checked={old || on} onChange={() => setPicked(p => (on ? p.filter(x => x !== t.name) : [...p, t.name]))} className="mt-0.5 shrink-0 accent-primary" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink-1"><span aria-hidden="true">{t.icon}</span> <span>{t.name}</span>{old && <span className="ml-2 text-[11px] font-normal text-ink-3">Déjà là</span>}</span>
                  <span className="block text-xs text-ink-3">{t.fields.map((f, i) => <React.Fragment key={fieldName(f)}>{i > 0 && ', '}<span>{fieldName(f)}</span></React.Fragment>)}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={add} disabled={busy || !picked.length} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{picked.length ? `Ajouter ${picked.length} type(s)` : 'Coche les types à ajouter'}</button>
    </div>
  );
}
