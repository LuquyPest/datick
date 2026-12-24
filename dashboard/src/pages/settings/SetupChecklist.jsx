import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronRight, Loader2, Minus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';

// Réglages → Mise en route (v11): what is set and what is left, from the real state of the space.
// v20.4: why each step matters, one open at a time (the first one left), and « Pas pour nous » for a
// step that does not concern the space: it no longer counts, and comes back in one click.
const HELP = {
  discord:  ['Le bot doit savoir qui répond et où créer les tickets.', 'Choisir les salons'],
  subjects: ['Un sujet range le ticket dès son arrivée, et l\'envoie à la bonne équipe.', 'Écrire les sujets'],
  email:    ['Les personnes écrivent à ton adresse de support, et chaque message devient un ticket.', 'Brancher l\'e-mail'],
  portal:   ['Chacun suit ses tickets et y répond sur le web, sans compte Discord.', 'Ouvrir l\'espace client'],
  team:     ['Quelqu\'un doit pouvoir prendre le relais quand tu n\'es pas là.', 'Inviter quelqu\'un'],
  sla:      ['Un délai annoncé, et Datick prévient avant qu\'il soit dépassé.', 'Fixer les délais'],
  kb:       ['Une réponse écrite une fois sert à tous, et évite des tickets.', 'Écrire un article'],
  backup:   ['Une copie chiffrée part seule ailleurs que sur le serveur.', 'Planifier la sauvegarde'],
  security: ['Un mot de passe volé ne suffit plus pour entrer.', 'Exiger le second facteur'],
};

export default function SetupChecklist() {
  const [s, setS] = useState(null);
  const [open, setOpen] = useState(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/config/setup-status').then(r => setS(r.data)).catch(() => setS(false)); }, []);
  if (s === null) return <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (!s || !Array.isArray(s.items)) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const next = s.items.find(i => !i.done && !i.skipped)?.id || null, shown = open === undefined ? next : open;
  const skip = async (i, skipped) => {
    setBusy(true);
    try { setS((await api.put(`/config/setup-status/${i.id}`, { skipped })).data); setOpen(undefined); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      <div className="h-2 rounded-full bg-overlay/6 overflow-hidden" role="progressbar" aria-label="Mise en route" aria-valuemin={0} aria-valuemax={s.total} aria-valuenow={s.done}>
        <div className="h-full bg-primary" style={{ width: `${s.total ? Math.round(s.done / s.total * 100) : 0}%` }} />
      </div>
      <p className="text-xs text-ink-3" role="status">{next ? `${s.done} sur ${s.total}` : 'Tout est en place.'}</p>
      <ul className="rounded-xl border border-overlay/8 divide-y divide-overlay/6">
        {s.items.map(i => {
          const on = shown === i.id, [why, action] = HELP[i.id] || [null, 'Ouvrir'];
          return (
            <li key={i.id}>
              <h3><button type="button" aria-expanded={on} aria-controls={`mise-en-route-${i.id}`} onClick={() => setOpen(on ? null : i.id)} className="w-full flex items-center gap-3 px-3 py-3 text-left rounded-xl hover:bg-overlay/3">
                <span aria-hidden="true" className={`w-6 h-6 rounded-full shrink-0 inline-flex items-center justify-center ${i.done ? 'bg-emerald-500/12 text-emerald-400' : 'bg-overlay/6 text-ink-3'}`}>{i.done ? <Check size={13} /> : i.skipped ? <Minus size={13} /> : null}</span>
                <span className={`flex-1 min-w-0 text-sm ${i.skipped && !i.done ? 'text-ink-3' : 'text-ink-1'}`}>{i.label}</span>
                <span className="text-[11px] text-ink-3">{i.done ? 'Fait' : i.skipped ? 'Pas pour nous' : 'À faire'}</span>
                {on ? <ChevronDown size={14} className="text-ink-4 shrink-0" aria-hidden="true" /> : <ChevronRight size={14} className="text-ink-4 shrink-0" aria-hidden="true" />}
              </button></h3>
              <div id={`mise-en-route-${i.id}`} hidden={!on} className="px-3 pb-4 pl-12 space-y-3">
                {why && <p className="text-xs text-ink-3">{why}</p>}
                <div className="flex flex-wrap gap-2">
                  <Link to={i.href || `/reglages/${i.page}`} className={i.done ? SECONDARY : PRIMARY}>{i.done ? 'Revoir' : action}</Link>
                  {!i.done && <button type="button" onClick={() => skip(i, !i.skipped)} disabled={busy} className={SECONDARY}>{i.skipped ? 'Remettre dans la liste' : 'Pas pour nous'}</button>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
