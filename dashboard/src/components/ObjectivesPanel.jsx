import React, { useState } from 'react';
import { Timer, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { uiLocale } from '../i18n';
import { fmtMinutes } from './SlaBadge';

// Fiche ticket → Objectifs SLA (v5.1): time to first response and to resolution; v12 (ROADMAP 2.3):
// next response, and the ticket's SLA history (pauses, breaches, justified exceptions); v12 (ROADMAP
// 2.4): the objective's name and the contract that gave it
const STATE = {
  ok: ['Dans les temps', 'text-emerald-300'], warning: ['Bientôt dépassé', 'text-amber-300'], breached: ['Dépassé', 'text-red-300'],
  met: ['Tenu', 'text-emerald-300'], missed: ['Manqué', 'text-red-300'], paused: ['En pause (en attente du demandeur)', 'text-ink-3'],
};
const fmtDate = d => new Date(d).toLocaleString(uiLocale(), { dateStyle: 'short', timeStyle: 'short' });
function Line({ label, o }) {
  if (!o) return null;
  const [text, cls] = STATE[o.state] || ['—', 'text-ink-3'];
  const extra = o.state === 'breached' ? ` (+${fmtMinutes(o.minutesLate)})` : ['ok', 'warning'].includes(o.state) ? ` · ${fmtMinutes(o.minutesLeft)} restant(s)` : '';
  return (
    <div className="text-xs">
      <p className="flex justify-between gap-2"><span className="text-ink-3">{label}</span><span className={`font-semibold ${cls}`}>{text}{extra}</span></p>
      <p className="text-[11px] text-ink-4">{`Échéance : ${fmtDate(o.dueAt)}`}</p>
    </div>
  );
}

const BREACH = { tto: 'Prise en charge dépassée', ttr: 'Résolution dépassée', nrt: 'Prochaine réponse dépassée', ola: 'Objectif interne dépassé' };
const label = e => (e.kind === 'pause' ? 'Pause (en attente du demandeur)'
  : e.kind === 'resume' ? (e.minutes ? `Reprise après ${fmtMinutes(e.minutes)} de pause` : 'Reprise')
  : e.kind === 'met' ? 'Prochaine réponse dans les temps' : BREACH[e.objective] || 'Objectif dépassé');

function Justify({ ticketId, e, onDone }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(e.justification || '');
  const [busy, setBusy] = useState(false);
  const send = async withdraw => {
    setBusy(true);
    try {
      const url = `/tickets/${ticketId}/sla/events/${e.id}/justification`;
      const r = withdraw ? await api.delete(url) : await api.put(url, { reason });
      onDone(r.data);
      toast.success(withdraw ? 'Justification retirée' : 'Dépassement justifié');
      setOpen(false);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  if (!open) {
    return (
      <span className="flex gap-2">
        <button type="button" onClick={() => setOpen(true)} className="text-[11px] text-primary-light hover:underline">{e.justified ? 'Modifier le motif' : 'Justifier'}</button>
        {e.justified && <button type="button" onClick={() => send(true)} disabled={busy} className="text-[11px] text-ink-3 hover:text-red-300">Retirer la justification</button>}
      </span>
    );
  }
  return (
    <div className="space-y-1.5 pt-1">
      <textarea value={reason} onChange={x => setReason(x.target.value)} maxLength={500} rows={2} placeholder="Motif du dépassement" aria-label="Motif du dépassement"
        className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary" />
      <div className="flex gap-2">
        <button type="button" onClick={() => send(false)} disabled={busy || reason.trim().length < 3} className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1">
          {busy && <Loader2 size={11} className="animate-spin" />}Enregistrer
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-2.5 py-1 rounded-lg text-[11px] text-ink-3 border border-overlay/8">Annuler</button>
      </div>
    </div>
  );
}

function History({ ticketId }) {
  const [data, setData] = useState(null);
  const load = () => api.get(`/tickets/${ticketId}/sla`).then(r => setData(Array.isArray(r.data?.events) ? r.data : false)).catch(() => setData(false));
  return (
    <details className="pt-1" onToggle={x => { if (x.currentTarget.open) load(); }}>
      <summary className="text-[11px] text-ink-3 cursor-pointer hover:text-ink-1">Historique SLA</summary>
      {data === null ? <Loader2 size={12} className="animate-spin text-ink-4 mt-1" />
        : data === false ? <p className="text-[11px] text-ink-4 mt-1">Indisponible.</p>
        : !data.events.length ? <p className="text-[11px] text-ink-4 mt-1">Aucun événement SLA</p>
        : (
          <ol className="mt-1.5 space-y-1.5">
            {data.events.map(e => (
              <li key={e.id} className="text-xs border-l-2 border-overlay/10 pl-2">
                <p className="flex justify-between gap-2">
                  <span className={e.kind === 'breach' ? (e.justified ? 'text-amber-300' : 'text-red-300') : e.kind === 'met' ? 'text-emerald-300' : 'text-ink-2'}>{label(e)}</span>
                  <span className="text-[11px] text-ink-4 shrink-0">{fmtDate(e.at)}</span>
                </p>
                {e.kind === 'breach' && e.justified && (
                  <p className="text-[11px] text-ink-3"><span className="font-semibold">Justifié</span>{e.justifiedBy && <> · <span translate="no">{e.justifiedBy}</span></>}{e.justification && <> : <span translate="no">{e.justification}</span></>}</p>
                )}
                {e.kind === 'breach' && data.canJustify && <Justify ticketId={ticketId} e={e} onDone={setData} />}
              </li>
            ))}
          </ol>
        )}
    </details>
  );
}

export default function ObjectivesPanel({ objectives, panelCard, ticketId }) {
  if (!objectives || (!objectives.tto && !objectives.ttr && !objectives.nrt && !objectives.ola)) return null;
  return (
    <div className={panelCard}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-4 mb-2 inline-flex items-center gap-1.5"><Timer size={12} aria-hidden="true" />Objectifs SLA</p>
      <div className="space-y-2">
        {objectives.policyName && (
          <div className="text-xs text-ink-3">
            <p>{`Objectif « ${objectives.policyName} »`}</p>
            {objectives.contract && <p>{objectives.contract.organization ? `Fourni par le contrat « ${objectives.contract.name} » de ${objectives.contract.organization}` : `Fourni par le contrat « ${objectives.contract.name} »`}</p>}
            {objectives.contract?.calendar && <p>Délais comptés sur les horaires du contrat</p>}
            {objectives.contract?.ended && <p>{`Contrat terminé le ${objectives.contract.endsOn} : ouvert pendant le contrat, le ticket garde cet objectif`}</p>}
          </div>
        )}
        <Line label="Prise en charge" o={objectives.tto} />
        <Line label="Prochaine réponse" o={objectives.nrt} />
        <Line label="Résolution" o={objectives.ttr} />
        <Line label="Objectif interne (équipe)" o={objectives.ola} />
        {ticketId && <History key={ticketId} ticketId={ticketId} />}
      </div>
    </div>
  );
}
