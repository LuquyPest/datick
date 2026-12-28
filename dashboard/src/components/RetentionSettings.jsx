import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { ask } from '../utils/ask';
import { fmtDate } from '../utils/format';

// Paramètres → Tickets → Rétention et archives (utils/ticketRetention.js, v5.7), founders
const INPUT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';

export default function RetentionSettings() {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);
  useEffect(() => { api.get('/ticket-retention').then(r => { setS(r.data); setSaved(r.data); }).catch(() => setS(false)); }, []);
  // v20.4: what the settings on the screen would treat today, before they are saved
  const [look, setLook] = useState(null);
  const { mode, months, archiveMonths } = s || {};
  useEffect(() => {
    if (!mode) return undefined;
    let on = true;
    const t = setTimeout(() => api.get('/ticket-retention/preview', { params: { mode, months, archiveMonths } }).then(r => on && setLook(r.data)).catch(err => on && setLook({ error: err.response?.data?.error || 'Erreur' })), 350);
    return () => { on = false; clearTimeout(t); };
  }, [mode, months, archiveMonths]);
  if (!s) return null;
  const changed = saved && ['mode', 'months', 'archiveMonths'].some(k => String(s[k]) !== String(saved[k]));
  const set = (k, v) => setS(x => ({ ...x, [k]: v }));
  const save = async () => {
    if (s.mode === 'delete' && !await ask(`Les tickets clos depuis plus de ${s.months} mois seront supprimés définitivement chaque nuit, avec leurs messages et pièces jointes. Continuer ?`)) return;
    setBusy(true);
    try { const { data } = await api.put('/ticket-retention', { mode: s.mode, months: s.months, archiveMonths: s.archiveMonths, expected: { mode: saved.mode, months: saved.months, archiveMonths: saved.archiveMonths } }); setS(data); setSaved(data); toast.success('Rétention enregistrée'); }
    catch (err) {
      const now = err.response?.status === 409 && err.response.data?.conflict?.current;
      // v22.0: what someone else set meanwhile is shown, nothing is replaced
      if (now) { setS(x => ({ ...x, ...now })); setSaved(x => ({ ...x, ...now })); toast.error('La conservation a été changée entre-temps : la page montre le réglage actuel, vérifie avant de recommencer', { duration: 7000 }); }
      else toast.error(err.response?.data?.error || 'Erreur');
    }
    setBusy(false);
  };
  const applyNow = async () => {
    if (!await ask(s.mode === 'delete' ? `Supprimer définitivement maintenant les ${s.due} ticket(s) concerné(s), avec leurs messages et pièces jointes ?` : `Anonymiser maintenant les ${s.due} ticket(s) concerné(s) ?`)) return;
    setBusy(true);
    try {
      const { data } = await api.post('/ticket-retention/apply', { confirm: true });
      toast.success(`${data.anonymized + data.deleted} ticket(s) traité(s)${data.remaining ? `, ${data.remaining} restant(s) pour la nuit` : ''}`);
      setS(x => ({ ...x, due: data.remaining })); setSaved(x => ({ ...x, due: data.remaining })); setLook(x => x && { ...x, due: data.remaining, oldest: data.remaining ? x.oldest : [] });
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2 text-ink-2">
        <label htmlFor="ret-mode">Tickets clos depuis plus de</label>
        <input type="number" min={1} max={240} value={s.months} onChange={e => set('months', e.target.value)} aria-label="Durée de conservation en mois" className={`${INPUT} w-20`} />
        <span>mois :</span>
        <select id="ret-mode" value={s.mode} onChange={e => set('mode', e.target.value)} className={INPUT}>
          <option value="off">conservés</option>
          <option value="anonymize">anonymisés</option>
          <option value="delete">supprimés</option>
        </select>
      </div>
      <p className="text-ink-3">Anonymiser retire le demandeur, le sujet, les messages, les transcripts, les pièces jointes, les copies, les champs et les réponses à l'enquête ; les dates, statuts, types, équipes, personnes assignées, temps et coûts restent pour les statistiques. Appliqué chaque nuit.</p>
      {s.mode !== 'off' && (
        <div className="rounded-xl border border-overlay/8 px-3 py-2.5 space-y-2">
          <div role="status" className="space-y-1">
            {!look ? <p className="text-ink-3">Calcul en cours…</p> : look.error ? <p className="text-red-400">{look.error}</p> : <>
              <p className={look.due ? 'text-amber-400' : 'text-ink-2'}>{`${look.due} ticket(s) concerné(s) aujourd'hui.`}</p>
              {look.oldest.length > 0 && <p className="text-ink-3">{'Les plus anciens : '}{look.oldest.map((t, i) => <React.Fragment key={t.id}>{i > 0 && ', '}<Link to={`/tickets/${t.id}`} className="text-primary-light underline">{`#${t.id}`}</Link>{' '}<span>{`(${fmtDate(t.closedAt, { dateStyle: 'medium' })})`}</span></React.Fragment>)}</p>}
              {changed && <p className="text-ink-3">Aperçu de ce qui est à l'écran : rien ne change avant « Enregistrer ».</p>}</>}
          </div>
          {!changed && s.due > 0 && <button type="button" onClick={applyNow} disabled={busy} className="px-2.5 py-1 rounded-lg border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50">Appliquer maintenant</button>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-ink-2">
        <span>Archiver les tickets clos depuis plus de</span>
        <input type="number" min={0} max={240} value={s.archiveMonths} onChange={e => set('archiveMonths', e.target.value)} aria-label="Archives après combien de mois" className={`${INPUT} w-20`} />
        <span>mois (0 : jamais)</span>
        {look?.archived > 0 && <span className="text-ink-3">{`${look.archived} ticket(s) aux archives`}</span>}
      </div>
      <p className="text-ink-3">Les archives sortent de la liste des tickets par défaut ; une recherche ou le filtre « Archives » les retrouve.</p>
      <button type="button" onClick={save} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">{busy && <Loader2 size={12} className="animate-spin" />} Enregistrer</button>
    </div>
  );
}
