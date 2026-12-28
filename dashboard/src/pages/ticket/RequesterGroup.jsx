import React from 'react';
import { Link } from 'react-router-dom';
import { FileText, User, Clock, X, UserPlus, Pin, UserRound } from 'lucide-react';
import CcPanel from '../../components/CcPanel';
import { contractBalance } from '../../components/ContractsPanel';
import CrmCard from '../../components/CrmCard';
import { fmtDate } from '../../utils/format';
import LabelChips from '../../components/LabelChips';
import RequesterContext from './RequesterContext';
import { SectionTitle, InfoRow, SideGroup } from './parts';

// Right column: who asked, and the participants
export default function RequesterGroup({ loadUserHistory, people, help, navigate, user, can, ticket, closedGroups, toggleGroup, panelCard }) {
  const { newParticipantId, setNewParticipantId, addingParticipant, addParticipant, removeParticipant } = people;
  const { memberSummary } = help;

  return (
    <SideGroup id="demandeur" icon={UserRound} title="Demandeur" open={!closedGroups.includes('demandeur')} onToggle={() => toggleGroup('demandeur')}>
      {/* INFORMATIONS */}
      <div className={panelCard}>
        <SectionTitle>Informations</SectionTitle>
        <InfoRow icon={User}       label="Propriétaire"  value={ticket.owner_tag} />
        {user?.role === 'fondateur' && (
          <button onClick={() => navigate(`/members?id=${ticket.owner_id}`)} className="text-[10px] text-ink-4 hover:text-primary-light ml-9 -mt-1">
            Données du membre (RGPD) →
          </button>
        )}
        <InfoRow icon={Clock}      label="Créé le"       value={fmtDate(ticket.created_at, { dateStyle: 'medium', timeStyle: 'short' })} />

        <InfoRow icon={FileText} label="Titre (= nom du salon Discord)" value={ticket.subject || '—'} />
      </div>
      {/* v15.2: the contact and their other tickets */}
      <RequesterContext ticket={ticket} panelCard={panelCard} onAll={loadUserHistory} />
      {/* LE MEMBRE (profil) */}
      {memberSummary && (
        <div className={panelCard}>
          <SectionTitle>Le membre</SectionTitle>
          <LabelChips labels={memberSummary.labels} size="text-[11px]" />
          {memberSummary.pinned.map(p => (
            <div key={p.id} className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-1.5">
              <p className="text-[11px] text-ink-1 whitespace-pre-wrap line-clamp-4"><Pin size={10} className="inline text-amber-400 mr-1" />{p.content}</p>
              <p className="text-[10px] text-ink-4 mt-0.5">{p.author_tag} · {fmtDate(p.created_at, { dateStyle: 'short' })}</p>
            </div>
          ))}
          {memberSummary.latest.map(p => (
            <div key={p.id} className="mt-2 px-0.5">
              <p className="text-[11px] text-ink-2 line-clamp-2">{p.content}</p>
              <p className="text-[10px] text-ink-4">{p.author_tag} · {fmtDate(p.created_at, { dateStyle: 'short' })}</p>
            </div>
          ))}
          <button onClick={() => navigate(`/profils/${encodeURIComponent(ticket.owner_id)}`)} className="mt-2.5 text-[11px] font-medium text-primary-light hover:underline">
            {memberSummary.count ? `Voir la fiche contact et les ${memberSummary.count} message(s)` : 'Voir la fiche contact · ajouter une note'}
          </button>
        </div>
      )}
      {ticket.organization && (
        <div className={panelCard}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-4 mb-1">Organisation</p>
          <a href={`/tickets?organization=${ticket.organization.id}`} className="text-sm text-ink-1 hover:underline">{ticket.organization.name}</a>
          {ticket.contract && <p className={`text-[11px] mt-1 ${ticket.contract.percent >= 100 ? 'text-red-400' : 'text-ink-3'}`}><Link to={`/contrats/${ticket.contract.id}`} className="hover:underline">{`Contrat « ${ticket.contract.name} » · ${contractBalance(ticket.contract)}`}</Link></p>}
        </div>
      )}
      {/* PARTICIPANTS */}
      <div className={panelCard}>
        <SectionTitle>Participants ({1 + (ticket.participants?.length || 0)})</SectionTitle>
        <div className="space-y-1.5 mb-3">
          <div className="flex items-center justify-between px-3 py-2 rounded-xl
                          bg-primary/8 border border-primary/15">
            <div className="min-w-0">
              <p className="text-xs text-ink-1 font-semibold truncate">{ticket.owner_tag}</p>
              <p className="text-[10px] text-ink-4 font-mono mt-0.5">{ticket.owner_id}</p>
            </div>
            <span className="text-[9px] font-bold uppercase tracking-wide text-primary-light
                             bg-primary/10 px-1.5 py-0.5 rounded-md shrink-0 ml-2 border border-primary/20">
              Auteur
            </span>
          </div>
          {ticket.participants?.map(p => (
            <div key={p.id}
              className="group flex items-center justify-between px-3 py-2 rounded-xl
                         bg-surface border border-overlay/6 hover:border-overlay/10 transition-colors">
              <div className="min-w-0">
                <p className="text-xs text-ink-1 font-semibold truncate">{p.tag}</p>
                <p className="text-[10px] text-ink-4 font-mono mt-0.5">{p.id}</p>
              </div>
              {ticket.status === 'open' && can('manage_participants') && (
                <button onClick={() => removeParticipant(p.id)} aria-label="Retirer le participant"
                  className="focus-visible:opacity-100 text-ink-4 hover:text-red-400 transition-colors
                             opacity-0 group-hover:opacity-100 ml-2 shrink-0">
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
        {ticket.status === 'open' && can('manage_participants') && (
          <div className="flex gap-1.5">
            <input type="text" value={newParticipantId}
              onChange={e => setNewParticipantId(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') addParticipant(); }}
              placeholder="Discord ID..."
              className="flex-1 min-w-0 bg-surface border border-overlay/[0.07] text-ink-1
                         placeholder-ink-4 rounded-xl px-2.5 py-2 text-xs focus:outline-hidden
                         focus:border-primary/50 font-mono transition-all" />
            <button onClick={addParticipant} aria-label="Ajouter le participant"
              disabled={!newParticipantId.trim() || addingParticipant}
              className="p-2 rounded-xl bg-surface border border-overlay/[0.07] text-ink-3
                         hover:text-ink-1 hover:bg-surface-hover hover:border-overlay/12
                         transition-all disabled:opacity-50 shrink-0">
              <UserPlus size={14} />
            </button>
          </div>
        )}
      </div>
      {/* COPIES (v5.0): tickets opened by e-mail */}
      {String(ticket.owner_id || '').startsWith('mail:') && <CcPanel ticketId={ticket.id} canEdit={can('reply_ticket')} panelCard={panelCard} />}
      <CrmCard ticketId={ticket.id} panelCard={panelCard} />
    </SideGroup>
  );
}
