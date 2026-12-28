import React from 'react';
import { Star, Clock, Activity } from 'lucide-react';
import ResolutionPanel from '../../components/ResolutionPanel';
import ObjectivesPanel from '../../components/ObjectivesPanel';
import { fmtDate } from '../../utils/format';
import ConfidentialAccess from '../../components/ConfidentialAccess';
import SlaBadge, { fmtMinutes } from '../../components/SlaBadge';
import { SectionTitle, SideGroup } from './parts';

// Right column: state of the ticket
export default function StateGroup({
  properties, waiting, STAGES, transitions, navigate, user, can, ticket, closedGroups, toggleGroup, loadTicket, panelCard,
}) {
  const { movingTicket, moveTicket } = properties;
  const { snoozeAt, setSnoozeAt, snoozeUntil, snoozePreset, wakeNow, followupText, setFollowupText, sendingFollowup, sendFollowup } = waiting;

  return (
    <SideGroup id="etat" icon={Activity} title="État" open={!closedGroups.includes('etat')} onToggle={() => toggleGroup('etat')}>
      {/* Confidential: who opened it (founders only) */}
      {ticket.visibility_grade_id === -1 && user?.role === 'fondateur' && (
        <div className={panelCard}>
          <SectionTitle>Consultations</SectionTitle>
          <ConfidentialAccess ticketId={ticket.id} />
        </div>
      )}
      {/* ÉTAPE */}
      {ticket.status === 'open' && can('reply_ticket') && (
        <div className={panelCard}>
          <SectionTitle>Statut</SectionTitle>
          <div id="stage-buttons" className="grid grid-cols-3 gap-1.5">
            {STAGES.map(st => {
              const active = (ticket.stage || 'open') === st.value;
              const configured = ticket.stages?.[st.value] !== false;
              const wf = transitions?.enabled ? transitions.options?.find(o => o.stage === st.value) : null;
              const blocked = !active && !!wf && !wf.allowed;
              return (
                <button key={st.value} onClick={() => moveTicket(st.value)}
                  disabled={movingTicket || active || !configured || blocked}
                  title={blocked ? wf.reason : configured ? `Passer en « ${st.label} »` : 'Aucune catégorie Discord associée (Paramètres)'}
                  className={`py-2 px-1 rounded-xl text-[11px] font-semibold border transition-all disabled:cursor-default
                              ${active ? st.cls : 'text-ink-3 border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4'}
                              ${!configured || blocked ? 'opacity-40' : ''}`}>
                  {st.label}
                </button>
              );
            })}
          </div>
          {ticket.stage_changed_at && (
            <p className="text-[10px] text-ink-4 mt-2">
              Dans ce statut depuis {fmtMinutes(Math.max(0, Math.floor((Date.now() - new Date(ticket.stage_changed_at).getTime()) / 60000)))}
              {ticket.sla ? ` · délai ${ticket.sla.hours} h` : ''}
            </p>
          )}
          {ticket.sla && <div className="mt-1.5"><SlaBadge sla={ticket.sla} bar /></div>}
        </div>
      )}
      {/* OBJECTIFS SLA (v5.1) */}
      <ObjectivesPanel objectives={ticket.objectives} panelCard={panelCard} ticketId={ticket.id} />
      {/* Resolution (and sharing with a guest, founders): closing and reopening are in the header */}
      {ticket.status === 'open' && can('close_ticket') && user?.role === 'fondateur' && (
        <div className={panelCard}>
          <button onClick={() => navigate(`/acces-invites?ticket=${ticket.id}`)}
            className="w-full py-2 px-3 text-xs rounded-xl font-medium border border-overlay/8 text-ink-2 hover:text-ink-1 hover:bg-overlay/4 transition-all">
            Partager avec un invité
          </button>
        </div>
      )}
      {can('close_ticket') && <ResolutionPanel ticket={ticket} settings={ticket.resolutionSettings} onChange={loadTicket} />}
      {/* MISE EN ATTENTE (v12) */}
      {ticket.status === 'open' && can('reply_ticket') && (
        <div className={panelCard}>
          <SectionTitle>Mettre en attente</SectionTitle>
          {ticket.snoozed_until ? (
            <div className="flex items-center gap-2 text-xs text-ink-2">
              <Clock size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
              <span className="flex-1">{`En attente jusqu'au ${fmtDate(ticket.snoozed_until, { dateStyle: 'medium', timeStyle: 'short' })}`}</span>
              <button onClick={wakeNow} className="px-2.5 py-1 rounded-lg text-[11px] text-ink-3 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">Réveiller</button>
            </div>
          ) : (
            <>
              <p className="text-[11px] text-ink-4 mb-2">Le ticket sort de la file et revient à la date choisie, ou dès que le demandeur répond.</p>
              <div className="grid grid-cols-3 gap-1.5 mb-2">
                {[[1, 'Demain 9 h'], [3, 'Dans 3 j'], [7, 'Dans 1 sem.']].map(([d, label]) => (
                  <button key={d} onClick={() => snoozePreset(d)}
                    className="py-1.5 rounded-lg text-[11px] text-ink-3 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">{label}</button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input type="datetime-local" value={snoozeAt} onChange={e => setSnoozeAt(e.target.value)} aria-label="Date de fin de la mise en attente"
                  className="flex-1 min-w-0 bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary/50" />
                <button onClick={() => snoozeAt && snoozeUntil(new Date(snoozeAt))} disabled={!snoozeAt}
                  className="px-2.5 rounded-xl text-xs text-ink-3 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4 disabled:opacity-50">Valider</button>
              </div>
            </>
          )}
        </div>
      )}
      {/* FUSION */}
      {ticket.merged_into && (
        <div className={panelCard}>
          <SectionTitle>Fusion</SectionTitle>
          <p className="text-xs text-ink-2">
            Fusionné dans{' '}
            <button onClick={() => navigate(`/tickets/${ticket.merged_into}`)} className="text-primary-light hover:underline font-semibold">
              #{ticket.merged_into}
            </button>
          </p>
        </div>
      )}
      {/* SATISFACTION */}
      {ticket.rating && (
        <div className={panelCard}>
          <SectionTitle>Satisfaction</SectionTitle>
          <div className="flex items-center gap-2">
            <div className="flex gap-0.5">
              {[1,2,3,4,5].map(i => (
                <Star key={i} size={15}
                  fill={i <= ticket.rating.rating ? '#f59e0b' : 'none'}
                  className={i <= ticket.rating.rating ? 'text-amber-400' : 'text-ink-4'} />
              ))}
            </div>
            <span className="text-sm text-ink-1 font-bold tabular-nums">{ticket.rating.rating}/5</span>
          </div>
          <p className="text-[10px] text-ink-4 mt-1.5">
            {fmtDate(ticket.rating.rated_at, { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
          {ticket.rating.comment && (
            <blockquote className="mt-2.5 pl-2.5 border-l-2 border-amber-400/40 text-xs text-ink-2 whitespace-pre-wrap wrap-break-word">
              {ticket.rating.comment}
            </blockquote>
          )}
          {ticket.rating.id && ticket.lowRatingThreshold > 0 && ticket.rating.rating <= ticket.lowRatingThreshold && <button type="button" onClick={() => navigate(`/satisfaction/reponses/${ticket.rating.id}`)} className="mt-2 py-1 text-xs text-primary-light underline">Voir le suivi de cette note</button>}
          {ticket.status === 'closed' && ticket.lowRatingThreshold > 0 && ticket.rating.rating <= ticket.lowRatingThreshold && can('reply_ticket') && (
            ticket.followup_at ? (
              <p className="text-[10px] text-emerald-400 mt-2.5">
                Membre recontacté par {ticket.followup_by_tag} · {fmtDate(ticket.followup_at, { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                <p className="text-[11px] text-amber-300">Note basse : recontacte le membre (MP, avec le bouton « Rouvrir » s'il est encore possible).</p>
                <textarea value={followupText} onChange={e => setFollowupText(e.target.value)} rows={3} maxLength={2000}
                  placeholder="Message" aria-label="Message de suivi"
                  className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:border-primary/50 resize-none" />
                <button onClick={sendFollowup} disabled={!followupText.trim() || sendingFollowup}
                  className="w-full py-2 text-xs rounded-xl font-semibold border bg-primary/10 text-primary-light border-primary/20 hover:bg-primary/20 disabled:opacity-50">
                  {sendingFollowup ? 'Envoi…' : 'Recontacter le membre'}
                </button>
              </div>
            )
          )}
        </div>
      )}
    </SideGroup>
  );
}
