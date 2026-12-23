import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Building2, ChevronDown, Columns2, ExternalLink, Loader2, Mail } from 'lucide-react';
import api from '../../api';
import { useStages } from '../../hooks/useStages';
import { fmtDate } from '../../utils/format';
import { panesOf, panesUrl, placeNextTo } from '../../utils/ticketPanes';
import { MESSAGE_KIND, SectionTitle } from './parts';

// v15.2: who asked, without leaving the ticket — the contact and their other tickets (GET
// /api/tickets/:id/requester, within what the reader may see); one opens in place on its last messages
const KINDS = { discord: 'Discord', email: 'E-mail', web: 'Web', whatsapp: 'WhatsApp', telegram: 'Telegram', sms: 'SMS', messenger: 'Messenger', instagram: 'Instagram', phone: 'Téléphone' };
const LAST = 3;
const LINK = 'inline-flex items-center gap-1 text-[11px] font-medium text-primary-light hover:underline';

function Preview({ id }) {
  const [notes, setNotes] = useState(null);
  useEffect(() => {
    let live = true;
    api.get(`/tickets/${id}/notes`).then(r => { if (live) setNotes(Array.isArray(r.data) ? r.data.filter(n => n.source !== 'system' && !n.deleted_at) : []); }).catch(() => { if (live) setNotes(false); });
    return () => { live = false; };
  }, [id]);
  if (notes === null) return <Loader2 size={13} className="animate-spin text-ink-4" />;
  if (!notes || !notes.length) return <p className="text-[11px] text-ink-3">{notes ? 'Aucun message' : 'Indisponible.'}</p>;
  return (
    <ul className="space-y-1.5">
      {notes.slice(-LAST).map(n => (
        <li key={n.id} className="text-[11px]">
          <p className="text-ink-3"><span className="text-ink-2 font-medium" translate="no">{n.author_tag}</span> <span>{MESSAGE_KIND[n.source]?.verb || 'a écrit'}</span> · <time>{fmtDate(n.created_at, { dateStyle: 'short' })}</time></p>
          <p className="text-ink-1 line-clamp-3 wrap-anywhere" translate="no">{n.content}</p>
        </li>
      ))}
    </ul>
  );
}

export default function RequesterContext({ ticket, panelCard, onAll }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const stages = useStages();
  const { id: routeId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    let live = true;
    setOpen(null);
    api.get(`/tickets/${ticket.id}/requester`).then(r => { if (live) setData(Array.isArray(r.data?.tickets) ? r.data : null); }).catch(() => { if (live) setData(null); });
    return () => { live = false; };
  }, [ticket.id, ticket.owner_id]);
  if (!data?.contact) return null;
  const { contact, tickets, total } = data;
  const stateOf = t => (t.status === 'closed' ? 'Fermé' : stages.find(s => s.key === (t.stage || 'open'))?.label || 'Ouvert');
  return (
    <>
      <div className={panelCard} data-requester>
        <SectionTitle>Contact</SectionTitle>
        <p className="text-sm font-medium text-ink-1 wrap-anywhere" translate="no">{contact.name}</p>
        <div className="mt-1 space-y-1 text-xs text-ink-2">
          {contact.email && <a href={`mailto:${contact.email}`} className="flex items-center gap-1.5 hover:underline"><Mail size={11} className="shrink-0 text-ink-4" aria-hidden="true" /><span className="wrap-anywhere" translate="no">{contact.email}</span></a>}
          {contact.organization && <p className="flex items-center gap-1.5"><Building2 size={11} className="shrink-0 text-ink-4" aria-hidden="true" /><span translate="no">{contact.organization.name}</span></p>}
          {contact.kinds.length > 0 && <p className="text-ink-3">{contact.kinds.map(k => KINDS[k] || k).join(', ')}</p>}
        </div>
        <button type="button" onClick={() => navigate(`/profils/${encodeURIComponent(data.memberId)}`)} className={`mt-2 ${LINK}`}>Voir la fiche contact</button>
      </div>
      <div className={panelCard} data-requester-tickets>
        <SectionTitle>{`Ses autres tickets (${total})`}</SectionTitle>
        {total === 0 ? <p className="text-xs text-ink-3">Premier ticket de cette personne, parmi ceux que tu peux voir.</p> : (
          <ul className="space-y-1.5">
            {tickets.map(t => {
              const shown = open === t.id;
              return (
                <li key={t.id} className="rounded-lg border border-overlay/8 bg-overlay/2">
                  <button type="button" onClick={() => setOpen(shown ? null : t.id)} aria-expanded={shown} className="w-full flex items-start gap-2 px-2.5 py-2 text-left rounded-lg hover:bg-overlay/4">
                    <span className="flex-1 min-w-0">
                      <span className={`block text-xs font-medium text-ink-1 wrap-anywhere ${shown ? '' : 'line-clamp-2'}`}>{t.subject ? <span translate="no">{t.subject}</span> : 'Sans sujet'}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-ink-3">
                        <span className="tabular-nums">{`#${t.id}`}</span>
                        <span className={`font-medium ${t.status === 'closed' ? 'text-ink-3' : 'text-primary-light'}`}>{stateOf(t)}</span>
                        <time>{fmtDate(t.created_at, { dateStyle: 'medium' })}</time>
                      </span>
                    </span>
                    <ChevronDown size={13} className={`mt-0.5 shrink-0 text-ink-4 transition-transform ${shown ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  {shown && (
                    <div className="px-2.5 pb-2.5 pt-1 space-y-2 border-t border-overlay/6">
                      <Preview id={t.id} />
                      <p className="flex flex-wrap gap-x-3 gap-y-1">
                        <button type="button" onClick={() => navigate(`/tickets/${t.id}`)} className={LINK}><ExternalLink size={11} aria-hidden="true" />Ouvrir le ticket</button>
                        {routeId && <button type="button" onClick={() => navigate(panesUrl(placeNextTo(panesOf(routeId, location.search), ticket.id, t.id), location.search))} className={`max-lg:hidden! ${LINK}`}><Columns2 size={11} aria-hidden="true" />Ouvrir à côté</button>}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {total > tickets.length && <button type="button" onClick={onAll} className={`mt-2 ${LINK}`}>Voir tous ses tickets</button>}
      </div>
    </>
  );
}
