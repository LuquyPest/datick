import React from 'react';
import { X, Link2 } from 'lucide-react';
import DevIssuesPanel from '../../components/DevIssuesPanel';
import AssetLinksPanel from '../../components/AssetLinksPanel';
import ObjectsPanel from '../../components/ObjectsPanel';
import ProblemsPanel from '../../components/ProblemsPanel';
import IncidentsPanel from '../../components/IncidentsPanel';
import ChangesPanel from '../../components/ChangesPanel';
import { SectionTitle, LINK_RELATIONS, LINK_CHOICES } from './parts';

// « Liens » tab
export default function LinksTab({ composer, relations, navigate, can, ticket, tabCard }) {
  const { setReplyText, setComposeMode, replyRef } = composer;
  const { linkInput, setLinkInput, linkRelation, setLinkRelation, addLink, removeLink } = relations;

  return (
    <div role="tabpanel" id="panel-liens" aria-labelledby="tab-liens" className="grid gap-4 xl:grid-cols-2 items-start">
      {/* TICKETS LIÉS */}
      {(ticket.links?.length > 0 || can('reply_ticket')) && (
        <div className={tabCard}>
          <SectionTitle>Tickets liés</SectionTitle>
          {ticket.children?.total > 0 && (
            <div className="mb-2">
              <p className="text-xs text-ink-3 mb-1">{`Enfants fermés : ${ticket.children.closed} / ${ticket.children.total}${ticket.closeChildrenWithParent ? ' · fermés avec ce ticket' : ''}`}</p>
              <div className="h-1.5 rounded-full bg-overlay/6 overflow-hidden" role="progressbar" aria-label="Enfants fermés" aria-valuemin={0} aria-valuemax={ticket.children.total} aria-valuenow={ticket.children.closed}>
                <div className="h-full bg-emerald-500" style={{ width: `${Math.round((ticket.children.closed / ticket.children.total) * 100)}%` }} />
              </div>
            </div>
          )}
          {ticket.links?.length > 0 && (
            <ul className="space-y-1 mb-2">
              {ticket.links.map(l => (
                <li key={l.id} className="flex items-center gap-1.5 text-xs">
                  <Link2 size={11} className="text-ink-4 shrink-0" />
                  <span className={`shrink-0 px-1.5 rounded-md text-[10px] ${l.relation === 'blocked_by' && l.status !== 'closed' ? 'bg-red-500/10 text-red-400' : 'bg-overlay/5 text-ink-3'}`}>{LINK_RELATIONS[l.relation] || LINK_RELATIONS.related}</span>
                  <button onClick={() => navigate(`/tickets/${l.id}`)} className="flex-1 min-w-0 text-left truncate text-ink-2 hover:text-primary-light">
                    #{l.id} — {l.subject || 'Sans sujet'} <span className="text-ink-4">· {l.owner_tag}{l.status === 'closed' ? ' · fermé' : ''}</span>
                  </button>
                  {can('reply_ticket') && <button onClick={() => removeLink(l.id)} aria-label={`Retirer le lien avec #${l.id}`} className="text-ink-4 hover:text-red-400"><X size={11} /></button>}
                </li>
              ))}
            </ul>
          )}
          {can('reply_ticket') && (
            <div className="flex flex-wrap gap-1.5">
              <select value={linkRelation} onChange={e => setLinkRelation(e.target.value)} aria-label="Relation avec l'autre ticket"
                className="bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2 py-2 text-xs">
                {Object.entries(LINK_CHOICES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <input value={linkInput} onChange={e => setLinkInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && addLink()}
                placeholder="N° de ticket" inputMode="numeric" aria-label="Numéro du ticket à lier"
                className="flex-1 min-w-0 bg-surface border border-overlay/[0.07] text-ink-1 placeholder-ink-4 rounded-xl px-2.5 py-2 text-xs focus:outline-hidden focus:border-primary/50" />
              <button onClick={addLink} className="px-2.5 rounded-xl text-xs text-ink-3 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">Lier</button>
            </div>
          )}
        </div>
      )}
      {/* PROBLÈMES (v5.5) */}
      <ProblemsPanel ticketId={ticket.id} panelCard={tabCard} canEdit={can('reply_ticket') && ticket.status === 'open'}
        onInsert={text => { setComposeMode('reply'); setReplyText(r => (r ? `${r}\n\n${text}` : text)); setTimeout(() => replyRef.current?.focus(), 30); }} />
      <IncidentsPanel ticketId={ticket.id} panelCard={tabCard} canLink={can('manage_settings') && ticket.status === 'open'} />
      <ChangesPanel ticketId={ticket.id} panelCard={tabCard} />
      <AssetLinksPanel type="ticket" targetId={ticket.id} panelCard={tabCard} canEdit={can('reply_ticket')} />
      <ObjectsPanel ticketId={ticket.id} panelCard={tabCard} canEdit={can('reply_ticket')} />
      <DevIssuesPanel ticket={ticket} panelCard={tabCard} canEdit={can('reply_ticket')} />
    </div>
  );
}
