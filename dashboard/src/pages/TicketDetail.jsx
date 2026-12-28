import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { X, Reply, Lock, MailWarning, Phone } from 'lucide-react';
import api from '../api';
import { useStages } from '../hooks/useStages';
import WhatsAppTemplate from '../components/WhatsAppTemplate';
import { useAi, useTranslations } from '../components/AiAssist';
import { SecretChoice } from '../components/TicketSecrets';
import ShortcutsHelp from '../components/ShortcutsHelp';
import toast from 'react-hot-toast';
import { fmtDate, fmtDay } from '../utils/format';
import { useAuth } from '../App';
import { isTyping } from '../utils/typing';
import { useSSE } from '../hooks/useSSE';
import SlaBadge from '../components/SlaBadge';
import { confirmToast } from '../utils/confirmToast';
import Splitter from '../components/Splitter';
import { updateDisplayPrefs, useDisplayPrefs, isSingleKey, singleKeysOn } from '../utils/displayPrefs';
import { resolveMessageColors } from '../utils/messageColors';
import useDialog from '../hooks/useDialog';
import { isCurrent, markPlay, movePlay, useAuto, usePlay } from '../utils/playQueue';
import { forgetTicket, keepTicket } from '../utils/offlineTickets';
import { SIDE_MIN, SIDE_MAX, SIDE_DEFAULT, stageOptions, getBubbleAlign, DETAIL_TABS } from './ticket/parts';
import useTicketPresence from './ticket/useTicketPresence';
import useTicketProperties from './ticket/useTicketProperties';
import useTicketComposer from './ticket/useTicketComposer';
import useTicketTemplates from './ticket/useTicketTemplates';
import useTicketWaiting from './ticket/useTicketWaiting';
import useTicketRelations from './ticket/useTicketRelations';
import useTicketHelp from './ticket/useTicketHelp';
import useTicketPeople from './ticket/useTicketPeople';
import useTicketNotes from './ticket/useTicketNotes';
import useTicketMore from './ticket/useTicketMore';
import ReopenModal from './ticket/ReopenModal';
import HistoryModal from './ticket/HistoryModal';
import TicketHeader from './ticket/TicketHeader';
import TicketTitle from './ticket/TicketTitle';
import WorkTab from './ticket/WorkTab';
import SideTab from './ticket/SideTab';
import LinksTab from './ticket/LinksTab';
import JournalTab from './ticket/JournalTab';
import ScheduledStrip from './ticket/ScheduledStrip';
import MessageForm from '../components/MessageForm';
import { nextOf } from '../components/NextStep';
import Conversation from './ticket/Conversation';
import Composer from './ticket/Composer';
import StateGroup from './ticket/StateGroup';
import RequesterGroup from './ticket/RequesterGroup';
import PropertiesGroup from './ticket/PropertiesGroup';
import HelpGroup from './ticket/HelpGroup';
import ActionsGroup from './ticket/ActionsGroup';

// The page of a ticket: what it loads and shares. Its parts, and what each one does, are in pages/ticket/
// pane: one of the windows side by side (pages/TicketWorkspace.jsx); onMaximize shows it alone
export default function TicketDetail({ embeddedId = null, onClose = null, pane = false, onMaximize = null }) {
  const stageList = useStages();
  const STAGES = stageOptions(stageList);
  // v12 (ROADMAP 2.1): statuses the workflow allows from here, with the reason of each refusal
  const [transitions, setTransitions] = useState(null);
  const { id: routeId } = useParams();
  const id = embeddedId ? String(embeddedId) : routeId;
  const embedded = !!embeddedId;
  const navigate = useNavigate();
  const goBack = () => (onClose ? onClose() : navigate('/tickets'));
  const { user } = useAuth();
  // v15.2: a list handled one after the other (utils/playQueue.js): what to do once this ticket is answered or closed
  const play = usePlay(user), autoNext = useAuto();
  const playing = isCurrent(play, id) && (!embeddedId || pane);
  const onPage = useRef(true);
  useEffect(() => { onPage.current = true; return () => { onPage.current = false; }; }, [id]);
  // Each action is shown according to the grade permission the API checks for it
  const can = perm => user?.role === 'fondateur' || !!user?.permissions?.includes(perm);

  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  // Below lg the information column is a drawer
  const [infoOpen, setInfoOpen] = useState(false);
  const [waTemplate, setWaTemplate] = useState(false); // v14.9
  const [later, setLater] = useState(false), [planned, setPlanned] = useState(0); // v20: « Envoyer plus tard »
  const replaceFollowLink = () => api.post(`/tickets/${id}/follow-link/replace`).then(() => toast.success('Nouveau lien envoyé par e-mail')).catch(err => toast.error(err.response?.data?.error || 'Erreur'));
  // v12 (ROADMAP 3.6): width of the right column on a wide screen, resizable, kept on the account
  const displayPrefs = useDisplayPrefs();
  const dense = displayPrefs.density === 'compact'; // v12.2: less room around messages and panels
  // v12.2: when this ticket was last looked at, read before the page marks it seen: the messages
  // that came after are under a « Nouveaux messages » line
  const [seenBefore] = useState(() => Number(localStorage.getItem(`ticket_seen_${id}`)) || 0);
  const savedSide = displayPrefs.panels?.ticketSide || SIDE_DEFAULT;
  // v12.1: with several windows side by side, the keyboard shortcuts act on the window that has the focus
  const rootRef = useRef(null);
  const paneRef = useRef(pane);
  paneRef.current = pane;
  const [sideW, setSideW] = useState(savedSide);
  useEffect(() => { setSideW(savedSide); }, [savedSide]);
  useEffect(() => setInfoOpen(false), [id]);
  // ?note=<id> (from the message search): scroll to that message and highlight it
  const [searchParams, setSearchParams] = useSearchParams();
  // v12.1: the open tab is in the address (?onglet=travail), except in the split view (the list owns the address)
  const [localTab, setLocalTab] = useState('conversation');
  const urlTab = searchParams.get('onglet');
  const tab = embeddedId ? localTab : (DETAIL_TABS.some(t => t[0] === urlTab) ? urlTab : 'conversation');
  const chooseTab = key => {
    if (embeddedId) return setLocalTab(key);
    setSearchParams(p => { const n = new URLSearchParams(p); if (key === 'conversation') n.delete('onglet'); else n.set('onglet', key); return n; }, { replace: true });
  };
  // v12.1: the groups of the right column a person closed, remembered on this browser
  const [closedGroups, setClosedGroups] = useState(() => { try { return JSON.parse(localStorage.getItem('datick.ticket.groups') || '[]'); } catch { return []; } });
  const toggleGroup = g => setClosedGroups(c => {
    const next = c.includes(g) ? c.filter(x => x !== g) : [...c, g];
    try { localStorage.setItem('datick.ticket.groups', JSON.stringify(next)); } catch { /* private browsing */ }
    return next;
  });
  const focusNote = parseInt(searchParams.get('note')) || null;
  const wantsClaim = searchParams.get('prendre') === '1'; // « Prendre » from Teams (utils/chatIntegrations.js)
  const [flashNote, setFlashNote] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [notes, setNotes] = useState([]);
  // Unsent texts survive leaving the page (per user, server and ticket)
  const ai = useAi(); // v12: null when the AI help is off
  const draftKey = user ? `${user.id}:${user.guildId}:${id}` : null;
  const [staff, setStaff] = useState([]);

  const people = useTicketPeople({ id, user, ticket, setTicket, wantsClaim, staff });
  const { addAssignee } = people;
  // An extension's panel asks to insert a text in the reply (v7, components/ExtensionPanels.jsx)
  const insertFromExtension = useCallback(text => { setComposeMode('reply'); setReplyText(v => (v ? `${v}\n${text}` : text)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [grades, setGrades] = useState([]);
  const [userHistory, setUserHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showReopenModal, setShowReopenModal] = useState(false);
  const reopenRef = useDialog(() => setShowReopenModal(false), { open: showReopenModal });
  const historyRef = useDialog(() => setShowHistory(false), { open: showHistory });
  const [reopenReason, setReopenReason] = useState('');
  const bottomRef = useRef(null);

  const ticketId = parseInt(id);

  const loadTicket = useCallback(() => {
    api.get(`/tickets/${id}`)
      .then(r => setTicket(r.data))
      .catch(err => { toast.error('Ticket introuvable'); if ([403, 404].includes(err.response?.status)) forgetTicket(user, id); })
      .finally(() => setLoading(false));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadNotes = useCallback(() => {
    api.get(`/tickets/${id}/notes`).then(r => { notesOf.current = String(id); setNotes(r.data); }).catch(() => {});
  }, [id]);
  // v15.0: kept on this device when the person asked for it, once both belong to the same ticket
  const notesOf = useRef(null);
  useEffect(() => { if (ticket && String(ticket.id) === String(id) && notesOf.current === String(id)) keepTicket(user, ticket, notes); }, [ticket, notes]); // eslint-disable-line react-hooks/exhaustive-deps

  // v12.4: messages of the requester translated by the AI, when the space turned it on
  const translated = useTranslations(ai, id, notes, !!ticket && String(ticket.id) === String(id) && (user?.role === 'fondateur' || !!user?.permissions?.includes('reply_ticket')) && ticket.visibility_grade_id !== -1 && !ticket.anonymized_at);

  const noteActions = useTicketNotes({ id, user, can, ticket, notes, setNotes });
  const { editingNote, setEditingNote, savingEdit, saveNoteEdit } = noteActions;

  useEffect(() => {
    loadTicket();
    loadNotes();
    api.get('/tickets/staff').then(r => setStaff(r.data)).catch(() => {});
    api.get('/grades').then(r => setGrades(r.data)).catch(() => {});
    api.get('/tags').then(r => setAllTags(r.data)).catch(() => {});
    api.get(`/tags/ticket/${id}`).then(r => setTicketTags(r.data)).catch(() => {});
    localStorage.setItem(`ticket_seen_${id}`, Date.now().toString());
  }, [loadTicket, loadNotes, id]);

  const focusedOnce = useRef(null);
  useEffect(() => {
    // Opened from a search result: show that message once, then follow new messages as usual
    const target = focusNote && focusedOnce.current !== `${id}:${focusNote}` && document.getElementById(`note-${focusNote}`);
    if (target) {
      focusedOnce.current = `${id}:${focusNote}`;
      target.scrollIntoView({ block: 'center' });
      setFlashNote(focusNote);
      setTimeout(() => setFlashNote(null), 3000);
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  const presence = useTicketPresence({ user, ticketId });
  const { typers, setTypers, setViewers } = presence;

  const readChat = () => api.get(`/tickets/${ticketId}`).then(r => setTicket(t => (t && t.id === r.data.id ? { ...t, liveChat: r.data.liveChat } : t))).catch(() => {});
  // A visitor who closes the page says nothing: asked again while they are there
  const chatOn = !!ticket?.liveChat?.online;
  useEffect(() => { if (!chatOn) return undefined; const every = setInterval(() => { if (document.visibilityState === 'visible') readChat(); }, 30000); return () => clearInterval(every); }, [chatOn, ticketId]); // eslint-disable-line react-hooks/exhaustive-deps
  useSSE({
    resync: () => { loadTicket(); loadNotes(); }, // v12: events missed while disconnected
    presence: (data) => { if (data.ticketId === ticketId) setViewers(Array.isArray(data.viewers) ? data.viewers : []); },
    availability: (data) => setStaff(list => list.map(m => (m.user_id === data.userId ? { ...m, availability: data.availability } : m))),
    typing: (data) => {
      if (data.ticketId !== ticketId || data.userId === user?.id) return;
      setTypers(prev => {
        const next = { ...prev };
        if (data.stop) delete next[data.userId];
        else next[data.userId] = { username: data.username, mode: data.mode, at: Date.now() };
        return next;
      });
    },
    // v23.2: the visitor of the live chat read, wrote or left: only this line of the ticket is replaced
    chat: (data) => { if (data.ticketId === ticketId) readChat(); },
    side: (data) => { if (data.ticketId === ticketId) loadTicket(); }, // v14.3: the count on the « Tiers » tab
    procedure: (data) => { if (data.ticketId === ticketId) setProcedures(data.procedures || []); },
    note_update: (data) => {
      if (data.ticketId !== ticketId) return;
      setNotes(prev => prev.map(n => (n.id === data.note.id ? { ...n, ...data.note } : n)));
    },
    note: (data) => {
      if (data.ticketId !== ticketId) return;
      setNotes(prev => {
        if (prev.some(n => n.id === data.note.id)) return prev;
        localStorage.setItem(`ticket_seen_${id}`, Date.now().toString());
        return [...prev, data.note];
      });
      if (data.note.source === 'system' && data.note.content?.startsWith('📭')) loadTicket(); // v12.3: a reply did not arrive
    },
    ticket: (data) => {
      if (data.id !== ticketId) return;
      setTicket(prev => prev ? { ...prev, ...data } : prev);
      if (data.subject !== undefined) setSubjectInput(data.subject || '');
      if (Array.isArray(data.ticket_tags)) setTicketTags(data.ticket_tags); // v21
    },
    participant_add: (data) => {
      if (data.ticketId !== ticketId) return;
      setTicket(prev => {
        if (!prev) return prev;
        if (prev.participants?.some(p => p.id === data.userId)) return prev;
        return { ...prev, participants: [...(prev.participants || []), { id: data.userId, tag: data.tag }] };
      });
    },
    participant_remove: (data) => {
      if (data.ticketId !== ticketId) return;
      setTicket(prev => prev ? {
        ...prev, participants: (prev.participants || []).filter(p => p.id !== data.userId)
      } : prev);
    }
  });

  /* ── keyboard shortcuts ─────────────────────────────────────── */
  useEffect(() => {
    function handler(e) {
      if (paneRef.current && !rootRef.current?.contains(document.activeElement)) return;
      if (isTyping()) return;
      if (isSingleKey(e) && !singleKeysOn()) return;
      if (e.key === 'Escape') { if (!paneRef.current) goBack(); return; }
      if (e.key === 'r' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setComposeMode('reply');
        setComposerOpen(true);
        setTimeout(() => replyRef.current?.focus(), 30);
        return;
      }
      if (e.key === 'n' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setComposeMode('note');
        setComposerOpen(true);
        setTimeout(() => replyRef.current?.focus(), 30);
        return;
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navigate]);

  /* ─── Actions ──────────────────────────────────────────────── */
  // v12: each change carries the value shown (« expected »). Changed meanwhile by someone else (409):
  // say who, show the ticket as it is now, change nothing (utils/ticketEditGuard.js)
  const fieldConflict = err => {
    const c = err?.response?.status === 409 && err.response.data?.conflict;
    if (!c || c.field === 'reply') return false;
    if (c.busy) toast.error('Quelqu\'un modifie ce ticket en ce moment : réessaie dans un instant', { duration: 6000 });
    else {
      toast.error(c.by ? `${c.by} a modifié le ticket entre-temps : la fiche est à jour, vérifie avant de recommencer` : 'Le ticket a été modifié entre-temps : la fiche est à jour, vérifie avant de recommencer', { duration: 6000 });
      loadTicket();
    }
    return true;
  };

  const properties = useTicketProperties({ id, ticket, setTicket, loadTicket, fieldConflict });
  const { teamList, setTicketTags, setAllTags, setSubjectInput } = properties;

  const composer = useTicketComposer({ pane, teamList, id, user, displayPrefs, notes, setNotes, draftKey, staff, grades, ticketId, loadTicket, typers });
  const {
    setReplyText, composeMode, setComposeMode, composerOpen, setComposerOpen, replyRef, secretAsk, withSecrets, setMacroTpl, visual, composeText,
    setComposeText,
  } = composer;

  const templating = useTicketTemplates({ user, ticket, composeMode, replyRef, setMacroTpl, composeText, setComposeText });

  // The delay before sending may end after the person left the ticket: they stay where they went
  const playingRef = useRef(false);
  playingRef.current = playing;
  const handled = ({ always = false } = {}) => {
    if (!playingRef.current || !onPage.current) return;
    if (always || autoNext) movePlay({ user, navigate, mark: 'done' }); else markPlay(ticketId, 'done');
  };
  // Solved or put on hold is handled too; the person goes on when they want
  const settled = !!(ticket?.resolved_at || ticket?.snoozed_until);
  const wasSettled = useRef(null);
  useEffect(() => {
    if (!ticket || String(ticket.id) !== String(id)) return;
    if (wasSettled.current?.id === ticket.id && !wasSettled.current.settled && settled && playingRef.current) markPlay(ticket.id, 'done');
    wasSettled.current = { id: ticket.id, settled };
  }, [ticket?.id, settled]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeStatus = async (status) => {
    // Closing with steps left in a procedure asks first
    const left = procedures.reduce((n, p) => n + (p.total - p.done), 0);
    if (status === 'closed' && left > 0 && !await confirmToast(`Il reste ${left} étape(s) de procédure non cochée(s). Fermer quand même ?`)) return;
    setActionLoading(true);
    try {
      await api.patch(`/tickets/${id}/status`, { status });
      setTicket(t => ({ ...t, status }));
      toast.success(status === 'closed' ? 'Ticket fermé' : 'Ticket réouvert');
      if (status === 'closed') handled();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setActionLoading(false); }
  };

  const editorSwitch = (
    <button type="button" onClick={() => updateDisplayPrefs({ editor: visual ? 'markdown' : 'visual' }, { delay: 0 }).catch(() => {})}
      title={visual ? 'Écrire avec les signes du Markdown (**gras**)' : 'Voir la mise en forme pendant l\'écriture'}
      className="ml-auto px-2 py-1 rounded-md text-[11px] text-ink-3 hover:text-ink-1 hover:bg-overlay/6">{visual ? 'Passer en Markdown' : 'Passer en éditeur visuel'}</button>
  );
  // More shortcuts (v5.4): a = take it, s = status, . / , = next / previous open ticket, ? = help
  const [showKeys, setShowKeys] = useState(false);
  const shortcutState = useRef({});
  shortcutState.current = { ticket, user, addAssignee };
  // v12.2: also a button (« Ticket suivant ») besides the . and , keys
  const neighbour = useCallback(async step => {
    if (playingRef.current) return movePlay({ user: shortcutState.current.user, navigate, step });
    const { ticket: t } = shortcutState.current;
    if (!t) return undefined;
    const { data: list } = await api.get('/tickets', { params: { status: 'open', page: 1 } }).catch(() => ({ data: { tickets: [] } }));
    const ids = (list.tickets || []).map(x => x.id);
    const i = ids.indexOf(t.id);
    const next = ids[i === -1 ? 0 : i + step];
    if (next && next !== t.id) navigate(`/tickets/${next}`);
    else toast('Pas d\'autre ticket ouvert dans ce sens', { icon: 'ℹ️' });
    return undefined;
  }, [navigate]);
  useEffect(() => {
    function handler(e) {
      if (paneRef.current && !rootRef.current?.contains(document.activeElement)) return;
      if (isTyping() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isSingleKey(e) && !singleKeysOn()) return;
      const { ticket: t, user: u, addAssignee: assign } = shortcutState.current;
      if (e.key === '?') { e.preventDefault(); setShowKeys(true); return; }
      if (!t) return;
      if (e.key === 'a' && t.status === 'open' && !(t.assignees || []).some(x => x.user_id === u?.id)) { e.preventDefault(); assign(u.id); return; }
      if (e.key === 's') { const b = document.querySelector('#stage-buttons button:not([disabled])'); if (b) { e.preventDefault(); b.focus(); } return; }
      if (e.key === '.') { e.preventDefault(); neighbour(1); return; }
      if (e.key === ',') { e.preventDefault(); neighbour(-1); }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [neighbour]);

  const relations = useTicketRelations({ id, navigate, setTicket });

  const waiting = useTicketWaiting({ id, loadTicket, withSecrets });

  const help = useTicketHelp({ id, ticket, notes, setReplyText, setComposeMode });
  const { procedures, setProcedures } = help;

  const noteEditor = note => (
    <div className="w-full max-w-sm space-y-1.5">
      <textarea value={editingNote.text} onChange={e => setEditingNote(x => ({ ...x, text: e.target.value }))} rows={3} maxLength={2000}
        aria-label="Nouveau texte" autoFocus
        onKeyDown={e => { if (e.key === 'Escape') setEditingNote(null); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveNoteEdit(); }}
        className="w-full bg-surface border border-primary/40 text-ink-1 rounded-xl px-3 py-2 text-sm focus:outline-hidden resize-y" />
      <div className="flex justify-end gap-2 text-xs">
        <button onClick={() => setEditingNote(null)} className="px-2.5 py-1 rounded-lg text-ink-3 hover:text-ink-1">Annuler</button>
        <button onClick={saveNoteEdit} disabled={savingEdit || !editingNote.text.trim()} className="px-2.5 py-1 rounded-lg bg-primary text-white font-semibold disabled:opacity-50">
          {note.source === 'reply' ? 'Corriger la réponse' : 'Enregistrer'}
        </button>
      </div>
    </div>
  );

  const loadUserHistory = async () => {
    try {
      const { data } = await api.get(`/tickets/${id}/history`);
      setUserHistory(data);
      setShowHistory(true);
    } catch { toast.error('Erreur'); }
  };

  const more = useTicketMore({ id, goBack: () => (playingRef.current ? handled({ always: true }) : goBack()), ticket, setTicket, loadTicket });

  useEffect(() => {
    if (!ticket?.id || ticket.status !== 'open') { setTransitions(null); return; }
    api.get(`/tickets/${ticket.id}/transitions`).then(r => setTransitions(r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : null)).catch(() => setTransitions(null));
  }, [ticket?.id, ticket?.stage, ticket?.status, ticket?.assignees?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ─── Loading / not found ──────────────────────────────────── */
  if (loading) return (
    <div className="flex-1 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-primary/40 border-t-primary rounded-full animate-spin" />
        <p className="text-sm text-ink-4">Chargement...</p>
      </div>
    </div>
  );
  if (!ticket) return (
    <div className="flex-1 p-6 text-red-400 text-sm">Ticket introuvable.</div>
  );

  const assignees   = ticket.assignees || [];
  const amAssigned  = assignees.some(a => a.user_id === user?.id);
  const canAssign   = can('claim_ticket');
  const assignable  = staff.filter(s => !assignees.some(a => a.user_id === s.user_id));

  /* ─── Shared panel card ─────────────────────────────────────── */
  const panelCard = dense ? 'px-4 py-2' : 'px-4 py-3.5'; // a part of a group of the right column
  const tones = resolveMessageColors(displayPrefs.messageColors, ticket.messageColors); // v12.1
  // v12.2: a line at each new day of the conversation, and one above the first message that came
  // since the last visit (not my own, not an event)
  const dayKey = d => fmtDay(d, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const today = dayKey(new Date()), yesterday = dayKey(new Date(Date.now() - 86400000));
  const firstNew = seenBefore ? notes.findIndex(n => new Date(n.created_at).getTime() > seenBefore && n.author_id !== user?.id && getBubbleAlign(n.source) !== 'event') : -1;
  const conversationMarks = (note, i) => {
    const k = dayKey(note.created_at);
    const day = i === 0 || dayKey(notes[i - 1].created_at) !== k;
    return [
      day && (
        <div key={`jour-${note.id}`} className="flex items-center gap-3 pt-1" data-day-separator>
          <span className="h-px flex-1 bg-overlay/8" aria-hidden="true" />
          <span className="text-[11px] font-medium text-ink-3 first-letter:uppercase">{k === today ? 'Aujourd\'hui' : k === yesterday ? 'Hier' : fmtDay(note.created_at, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
          <span className="h-px flex-1 bg-overlay/8" aria-hidden="true" />
        </div>
      ),
      i === firstNew && (
        <div key="nouveaux" id="nouveaux-messages" className="flex items-center gap-3">
          <span className="h-px flex-1 bg-primary/50" aria-hidden="true" />
          <span className="text-[11px] font-semibold text-primary-light">Nouveaux messages</span>
          <span className="h-px flex-1 bg-primary/50" aria-hidden="true" />
        </div>
      ),
    ];
  };
  const tabCard = 'bg-surface-card rounded-xl border border-overlay/8 p-4'; // a card of the « Tâches et temps » and « Liens » tabs
  const headerIcon = 'p-2 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6 border border-overlay/[0.07] transition-all';
  const headerBtn = 'flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-ink-2 hover:text-ink-1 hover:bg-overlay/6 border border-overlay/[0.07] transition-all';
  const isIncident = ticket.types?.enabled && ticket.ticket_type === 'incident';
  const ownerKind = String(ticket.owner_id || '');
  const channel = ownerKind.startsWith('mail:') ? 'E-mail' : ownerKind.startsWith('web:') ? 'Web' : { wa: 'WhatsApp', fb: 'Messenger', ig: 'Instagram', tg: 'Telegram', sms: 'SMS', tel: 'Téléphone' }[ownerKind.split(':')[0]] || 'Discord';
  // The reply box is in the conversation tab: the header buttons (and the panels that write in it) bring it back
  const openComposer = mode => { chooseTab('conversation'); setComposeMode(mode); setComposerOpen(true); setTimeout(() => replyRef.current?.focus(), 50); };

  return (
    <div ref={rootRef} data-density={dense ? 'compact' : undefined} className="flex flex-1 min-h-0 h-full overflow-hidden">
      {showKeys && <ShortcutsHelp which="ticket" onClose={() => setShowKeys(false)} />}

      {/* ── Modal: réouvrir ─────────────────────────────────── */}
      {showReopenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <ReopenModal id={id} setTicket={setTicket} actionLoading={actionLoading} setActionLoading={setActionLoading}
            setShowReopenModal={setShowReopenModal} reopenRef={reopenRef} reopenReason={reopenReason} setReopenReason={setReopenReason} />
        </div>
      )}

      {/* ── Modal: historique ───────────────────────────────── */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <HistoryModal navigate={navigate} ticket={ticket} userHistory={userHistory} setShowHistory={setShowHistory} historyRef={historyRef} />
        </div>
      )}

      {/* ══════════════ Left column: chat ═════════════════════ */}
      {/* With large text or on a very small screen, the whole column scrolls rather than cutting the reply box */}
      <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-x-hidden overflow-y-auto">

        {/* Header: where the ticket is, its state, and what can be done with it (v12.1) */}
        <TicketHeader presence={presence} more={more} pane={pane} onMaximize={onMaximize} id={id} embedded={embedded} goBack={goBack} can={can}
          ticket={ticket} setTicket={setTicket} infoOpen={infoOpen} setInfoOpen={setInfoOpen} actionLoading={actionLoading}
          setShowReopenModal={setShowReopenModal} fieldConflict={fieldConflict} changeStatus={changeStatus} neighbour={playing ? null : neighbour}
          loadUserHistory={loadUserHistory} headerIcon={headerIcon} headerBtn={headerBtn} openComposer={openComposer} />

        {/* Title, requester and tabs stay in view: only the content of the tab scrolls (v12.1) */}
        <TicketTitle properties={properties} can={can} ticket={ticket} tab={tab} chooseTab={chooseTab} loadUserHistory={loadUserHistory}
          isIncident={isIncident} channel={channel} next={nextOf(ticket, notes)} onTake={ticket.status === 'open' && !assignees.length && canAssign ? () => addAssignee(user.id) : null} />

        {/* Content of the open tab */}
        {/* focusable: it scrolls on its own, the keyboard must reach it even without a link inside (WCAG 2.1.1) */}
        <div tabIndex={0} className="flex-1 min-h-20 overflow-y-auto px-3 sm:px-6 py-4 space-y-5 in-data-[density=compact]:py-2 in-data-[density=compact]:space-y-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
          {tab === 'travail' && (
            <WorkTab help={help} stageList={stageList} user={user} can={can} ticket={ticket} staff={staff} ticketId={ticketId} loadTicket={loadTicket}
              tabCard={tabCard} />
          )}
          {tab === 'tiers' && (
            <SideTab ticket={ticket} canWrite={can('reply_ticket')} withSecrets={composer.withSecrets} draftKey={draftKey} tabCard={tabCard} onRead={loadTicket} />
          )}
          {tab === 'liens' && (
            <LinksTab composer={composer} relations={relations} navigate={navigate} can={can} ticket={ticket} tabCard={tabCard} />
          )}
          {tab === 'historique' && <JournalTab ticket={ticket} tabCard={tabCard} />}

          <Conversation noteActions={noteActions} relations={relations} id={id} navigate={navigate} can={can} ticket={ticket} dense={dense} tab={tab}
            flashNote={flashNote} notes={notes} grades={grades} bottomRef={bottomRef} loadNotes={loadNotes} translated={translated}
            noteEditor={noteEditor} tones={tones} conversationMarks={conversationMarks} />
        </div>

        {/* v12.3: the last e-mail to the requester did not arrive; shown even when the reply box is folded or the ticket closed */}
        {tab === 'conversation' && ticket.emailProblem && ['bounced', 'failed'].includes(ticket.emailProblem.status) && (
          <div className="shrink-0 px-4 sm:px-5 py-2 border-t border-overlay/6">
            <div role="alert" className="flex items-start gap-2 px-3 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-ink-1">
              <MailWarning size={14} className="text-red-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold">{`Ta dernière réponse n'est pas arrivée à ${ticket.emailProblem.address}`}</p>
                {ticket.emailProblem.reason && <p className="text-ink-3 wrap-break-word" translate="no">{ticket.emailProblem.reason}</p>}
              </div>
            </div>
          </div>
        )}

        {/* v12.4: Meta refuses a free answer 24 h after the person's last message; v14.9: a template may leave on WhatsApp */}
        {tab === 'conversation' && ticket.status === 'open' && ticket.messaging && !ticket.messaging.open && (
          <div className="shrink-0 px-4 sm:px-5 py-2 border-t border-overlay/6 space-y-2">
            <p role="status" className="flex flex-wrap items-start gap-2 px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-ink-1">
              <MailWarning size={14} className="text-amber-400 mt-0.5 shrink-0" aria-hidden="true" />
              <span className="flex-1 min-w-[min(12rem,100%)]">{`Cette personne n'a pas écrit depuis plus de 24 heures : ${ticket.messaging.label || 'WhatsApp'} refusera ta réponse jusqu'à son prochain message.`}</span>
              {ticket.messaging.templates && can('reply_ticket') && !waTemplate && <button type="button" onClick={() => setWaTemplate(true)} className="text-primary-light font-semibold hover:underline">Envoyer un modèle WhatsApp</button>}
            </p>
            {waTemplate && <WhatsAppTemplate ticketId={ticket.id} onClose={() => setWaTemplate(false)} onSent={() => { setWaTemplate(false); loadNotes(); }} />}
          </div>
        )}

        {/* v13: opened by phone, nothing written here reaches the person */}
        {tab === 'conversation' && ticket.status === 'open' && ticket.phoneCall && (
          <div className="shrink-0 px-4 sm:px-5 py-2 border-t border-overlay/6">
            <p role="status" className="flex items-start gap-2 px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-ink-1">
              <Phone size={14} className="text-amber-400 mt-0.5 shrink-0" aria-hidden="true" />
              <span><span>Cette personne a appelé : une réponse écrite ici ne lui arrive pas.</span>{ticket.phoneCall.phone && <> <a href={`tel:${ticket.phoneCall.phone}`} className="text-primary-light underline"><span>Rappeler</span> <span translate="no">{ticket.phoneCall.phone}</span></a></>}</span>
            </p>
          </div>
        )}

        {/* v20: what leaves later on this ticket, and the text of the reply box kept for later */}
        {tab === 'conversation' && ticket.status === 'open' && <ScheduledStrip ticketId={ticket.id} refreshKey={planned} />}
        {later && <MessageForm ticket={ticket} text={composeText} onClose={() => setLater(false)} onSaved={() => { setReplyText(''); setPlanned(n => n + 1); }} />}

        {/* Compose box */}
        {tab === 'conversation' && ticket.status === 'open' && can('reply_ticket') && !composerOpen && !composeText && (
          <div className="border-t border-overlay/6 glass-dark px-4 py-2.5 shrink-0 flex gap-2">
            <button onClick={() => openComposer('reply')} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-primary-light">
              <Reply size={13} /> Répondre
            </button>
            <button onClick={() => openComposer('note')} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-ink-2 hover:text-ink-1 hover:bg-overlay/6 border border-overlay/[0.07]">
              <Lock size={12} /> Note interne
            </button>
          </div>
        )}
        {tab === 'conversation' && ticket.status === 'open' && can('reply_ticket') && (composerOpen || !!composeText) && (
          <Composer composer={composer} properties={properties} templating={templating} presence={presence} STAGES={STAGES} id={id} user={user}
            can={can} ticket={ticket} actionLoading={actionLoading} ai={ai} changeStatus={changeStatus} editorSwitch={editorSwitch} onHandled={handled} onLater={() => setLater(true)} />
        )}
      </div>

      {/* ══════════════ Right column: sidebar (drawer below lg) ═════ */}
      {/* Embedded (split view): the column is always a drawer, the list takes the room */}
      {infoOpen && <div className={`fixed inset-0 z-30 bg-black/50 ${embedded ? '' : 'lg:hidden'}`} onClick={() => setInfoOpen(false)} />}
      {!embedded && (
        <Splitter label="Largeur du panneau du ticket" value={sideW} min={SIDE_MIN} max={SIDE_MAX} defaultValue={SIDE_DEFAULT}
          toValue={(dx, v) => v - dx} onChange={setSideW} onCommit={w => updateDisplayPrefs({ panels: { ticketSide: w } }).catch(() => {})}
          className="hidden lg:block self-stretch" />
      )}
      <div style={embedded ? undefined : { '--side-w': `${sideW}px` }} className={`fixed inset-y-0 right-0 z-40 w-[85vw] max-w-sm bg-surface transition-transform
                      ${embedded ? '' : 'lg:static lg:z-auto lg:h-auto lg:w-(--side-w) lg:max-w-none lg:translate-x-0 lg:visible lg:bg-surface/60'}
                      shrink-0 h-dvh overflow-y-auto border-l border-overlay/6 backdrop-blur-xs
                      ${infoOpen ? 'translate-x-0' : 'translate-x-full invisible'}`}>
        <div className="p-4 space-y-3">
          <div className={`flex justify-end ${embedded ? '' : 'lg:hidden'} -mb-2`}>
            <button onClick={() => setInfoOpen(false)} aria-label="Fermer le panneau"
              className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6"><X size={16} /></button>
          </div>

          {/* v12.1: the ticket at a glance, always at the top of the column */}
          <section aria-label="Résumé du ticket" className="rounded-2xl border border-overlay/8 bg-surface-card shadow-card p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold
                                ${ticket.status !== 'open' ? 'bg-emerald-500/12 text-emerald-400' : ticket.snoozed_until ? 'bg-amber-500/12 text-amber-400' : 'bg-primary/12 text-primary-light'}`}>
                <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                {ticket.status !== 'open' ? 'Fermé' : ticket.snoozed_until ? 'En attente' : 'Ouvert'}
              </span>
              {ticket.status === 'open' && <span className="text-xs text-ink-3">{STAGES.find(st => st.value === (ticket.stage || 'open'))?.label}</span>}
            </div>
            {ticket.closed_at && (
              <p className="text-xs text-ink-3">
                <span>{`Fermé le ${fmtDate(ticket.closed_at, { dateStyle: 'medium', timeStyle: 'short' })}`}</span>
                {ticket.closed_by_tag && <span>{` par ${ticket.closed_by_tag}`}</span>}
              </p>
            )}
            {ticket.status === 'open' && ticket.sla && <SlaBadge sla={ticket.sla} bar />}
            <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
              <dt className="text-ink-3">Demandeur</dt>
              <dd className="text-ink-1 truncate" translate="no">{ticket.owner_tag || '—'}</dd>
              <dt className="text-ink-3">Attribué à</dt>
              <dd className="text-ink-1 truncate">{assignees.length ? <span translate="no">{assignees.map(a => a.username).join(', ')}</span> : <span className="text-ink-4">Personne</span>}</dd>
              <dt className="text-ink-3">Créé le</dt>
              <dd className="text-ink-1">{fmtDate(ticket.created_at, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
              {ticket.followLink && <>
                <dt className="text-ink-3">Lien de suivi</dt>
                <dd className="text-ink-1"><span>Actif</span>{can('reply_ticket') && <> · <button type="button" onClick={replaceFollowLink} title="Le lien envoyé avant cesse de marcher ; un nouveau part par e-mail au demandeur" className="text-primary-light hover:underline">Remplacer</button></>}</dd>
              </>}
            </dl>
          </section>

          <StateGroup properties={properties} waiting={waiting} STAGES={STAGES} transitions={transitions} navigate={navigate} user={user} can={can}
            ticket={ticket} closedGroups={closedGroups} toggleGroup={toggleGroup} loadTicket={loadTicket} panelCard={panelCard} />

          <RequesterGroup loadUserHistory={loadUserHistory} people={people} help={help} navigate={navigate} user={user} can={can} ticket={ticket} closedGroups={closedGroups}
            toggleGroup={toggleGroup} panelCard={panelCard} />

          <PropertiesGroup properties={properties} people={people} user={user} can={can} ticket={ticket} setTicket={setTicket}
            closedGroups={closedGroups} toggleGroup={toggleGroup} grades={grades} assignees={assignees} amAssigned={amAssigned}
            canAssign={canAssign} assignable={assignable} panelCard={panelCard} />

          <HelpGroup composer={composer} help={help} navigate={navigate} can={can} ticket={ticket} closedGroups={closedGroups}
            toggleGroup={toggleGroup} ai={ai} insertFromExtension={insertFromExtension} panelCard={panelCard} />

          <ActionsGroup waiting={waiting} relations={relations} more={more} navigate={navigate} user={user} can={can} ticket={ticket}
            closedGroups={closedGroups} toggleGroup={toggleGroup} notes={notes} insertFromExtension={insertFromExtension}
            panelCard={panelCard} />
        </div>
      </div>
      {secretAsk && <SecretChoice types={secretAsk.types} internal={secretAsk.internal} onChoice={secretAsk.resolve} />}
    </div>
  );
}
