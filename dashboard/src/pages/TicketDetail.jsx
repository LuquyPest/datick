import React, { Suspense, lazy, useEffect, useLayoutEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Star, FileText, User, Clock, X, Send,
  MessageSquare, Reply, UserPlus, Pencil,
  Lock, CheckCircle2, Eye, EyeOff, Layers, Check, ChevronDown, History, Users, Sparkles, GitMerge, Paperclip, AlarmClock, Link2, PanelRight, Pin, PinOff, Volume2, Bell, BellRing, ImagePlus, Scissors,
  AlertTriangle, Ticket as TicketIcon, Activity, UserRound, SlidersHorizontal, Lightbulb, Ellipsis, ListChecks, ChevronRight, ChevronsRight, Maximize2, MailWarning, Phone,
} from 'lucide-react';
import api from '../api';
import { useStages, STAGE_CLS } from '../hooks/useStages';
import ApprovalPanel from '../components/ApprovalPanel';
import SignaturesPanel from '../components/SignaturesPanel';
import { useAi, useTranslations, AiCompose, AiSummary, MessageTranslation } from '../components/AiAssist';
import TicketSecrets, { NoteSecrets, SecretChoice } from '../components/TicketSecrets';
import CcPanel from '../components/CcPanel';
import ResolutionPanel from '../components/ResolutionPanel';
import ObjectivesPanel from '../components/ObjectivesPanel';
import { contractBalance } from '../components/ContractsPanel';
import CrmCard from '../components/CrmCard';
import DevIssuesPanel from '../components/DevIssuesPanel';
import ExtensionPanels from '../components/ExtensionPanels';
import AssetLinksPanel from '../components/AssetLinksPanel';
import ObjectsPanel from '../components/ObjectsPanel';
import Recorder from '../components/Recorder';
import TasksPanel from '../components/TasksPanel';
import CostPanel from '../components/CostPanel';
import ProblemsPanel from '../components/ProblemsPanel';
import IncidentsPanel from '../components/IncidentsPanel';
import ChangesPanel from '../components/ChangesPanel';
import FormatBar, { formatKeys } from '../components/FormatBar';
import ShortcutsHelp from '../components/ShortcutsHelp';
import { LEVEL_LABELS, URGENCY_LABELS, IMPACT_LABELS, LEVEL_CLS } from '../utils/priorityLevels';
import Badge from '../components/Badge';
import Select from '../components/Select';
import toast from 'react-hot-toast';
import { fmtDate, fmtDay } from '../utils/format';
import { useAuth } from '../App';
import useDraft, { dropDraft } from '../hooks/useDraft';
import { isTyping } from '../utils/typing';
import MessageContent from '../components/MessageContent';
import DiscordPreview from '../components/DiscordPreview';
import ConfidentialAccess from '../components/ConfidentialAccess';
import SplitTicketModal from '../components/SplitTicketModal';
import KbSuggestions from '../components/KbSuggestions';
import TimeTracker from '../components/TimeTracker';
import LabelChips from '../components/LabelChips';
import { useSSE } from '../hooks/useSSE';
import SlaBadge, { fmtMinutes } from '../components/SlaBadge';
import { confirmToast } from '../utils/confirmToast';
import AccessPicker, { accessSummary, FILE_ALL_LABEL } from '../components/AccessPicker';
import { availabilityLabel } from '../utils/availability';
import Splitter from '../components/Splitter';
import { updateDisplayPrefs, useDisplayPrefs, isSingleKey, singleKeysOn } from '../utils/displayPrefs';
import { resolveMessageColors, cardClass } from '../utils/messageColors';
import useDialog from '../hooks/useDialog';

const SIDE_MIN = 220, SIDE_MAX = 640, SIDE_DEFAULT = 340; // px, same bounds as the server (web/routes/profile.js)

// {{username}}, {{ticket_id}}… and the custom fields of the ticket ({{commande}}…)
function hasVars(text) { return /\{\{[a-z][a-z0-9_]*\}\}/i.test(text); }

function resolveVars(text, ticket, staffUsername) {
  const date = fmtDay();
  // v12 (ROADMAP 2.6): the variables of the fields this person may not see become empty
  const fieldValues = new Map([...(ticket?.masked_vars || []).map(v => [v, '']), ...(ticket?.fields || []).map(f => [f.variable, f.value ?? ''])]);
  return text
    .replace(/\{\{([a-z][a-z0-9_]*)\}\}/gi, (m, v) => (fieldValues.has(v.toLowerCase()) ? fieldValues.get(v.toLowerCase()) : m))
    .replace(/\{\{username\}\}/gi,   ticket?.owner_tag   ?? '')
    .replace(/\{\{ticket_id\}\}/gi,  String(ticket?.id   ?? ''))
    .replace(/\{\{date\}\}/gi,       date)
    .replace(/\{\{staff_name\}\}/gi, staffUsername        ?? '')
    .replace(/\{\{subject\}\}/gi,    ticket?.subject     ?? '');
}

const PRIORITY_LABELS = { low: 'Faible', normal: 'Normal', urgent: 'Urgent' };
// The statuses of the space (built-in and custom), as buttons and options
const stageOptions = stages => stages.map(st => ({ value: st.key, label: st.label, cls: (STAGE_CLS[st.color] || STAGE_CLS.slate).badge }));

const PRIORITY_ACTIVE = {
  low:    'bg-sky-500/10 text-sky-400 border-sky-500/20',
  normal: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  urgent: 'bg-red-500/10 text-red-400 border-red-500/20',
};

/* ─── Sub-components ─────────────────────────────────────────── */
function SectionTitle({ children }) {
  return (
    <p className="text-[11px] font-semibold text-ink-3 uppercase tracking-wide mb-2.5">{children}</p>
  );
}

function InfoRow({ icon: Icon, label, value }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2.5 py-2 border-b border-overlay/4 last:border-0">
      <div className="w-6 h-6 rounded-lg bg-overlay/4 flex items-center justify-center shrink-0 mt-0.5">
        <Icon size={11} className="text-ink-3" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] text-ink-4 leading-tight font-medium">{label}</p>
        <p className="text-xs text-ink-2 mt-0.5 break-all">{value}</p>
      </div>
    </div>
  );
}

function getBubbleAlign(source) {
  if (source === 'user') return 'left';
  if (source === 'system') return 'event';
  if (source === 'web')  return 'center';
  return 'right';
}

// Colleagues who have this ticket open right now (avatars, names on hover)
function Viewers({ viewers }) {
  if (!viewers.length) return null;
  const names = viewers.map(v => v.username).join(', ');
  const label = `${names} ${viewers.length > 1 ? 'ont' : 'a'} aussi ce ticket ouvert`;
  return (
    <div className="flex items-center gap-1.5" title={label} aria-label={label} role="status">
      <Eye size={12} className="text-amber-400" />
      <div className="flex -space-x-1.5">
        {viewers.slice(0, 4).map(v => (
          v.avatar
            ? <img key={v.userId} src={`https://cdn.discordapp.com/avatars/${v.userId}/${v.avatar}.webp?size=32`} alt=""
                className="w-5 h-5 rounded-full ring-2 ring-base object-cover" />
            : <span key={v.userId} className="w-5 h-5 rounded-full ring-2 ring-base bg-primary/40 text-[9px] font-bold text-white flex items-center justify-center">
                {v.username?.[0]?.toUpperCase() || '?'}
              </span>
        ))}
      </div>
      <span className="text-[11px] text-amber-400 font-medium hidden sm:inline">
        {viewers.length === 1 ? viewers[0].username : `${viewers.length} collègues`}
      </span>
    </div>
  );
}

const VisualEditor = lazy(() => import('../components/VisualEditor')); // v12.3
const STAFF_REPLY_SOURCES = new Set(['reply', 'scheduled', 'discord']);

function DiscordAvatar({ authorId, authorAvatar, authorTag, gradient }) {
  const avatarUrl = authorId && authorAvatar
    ? `https://cdn.discordapp.com/avatars/${authorId}/${authorAvatar}.webp?size=64`
    : null;

  const base = 'w-8 h-8 rounded-full shadow-md shrink-0 mb-1';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={authorTag || ''}
        className={`${base} object-cover`}
      />
    );
  }
  return (
    <div className={`${base} bg-linear-to-br ${gradient}
                     flex items-center justify-center text-xs font-bold text-white`}>
      {authorTag?.[0]?.toUpperCase() || '?'}
    </div>
  );
}

/* ─── Main component ─────────────────────────────────────────── */
// embeddedId: shown next to the ticket list (split view, Tickets page); onClose leaves it
// Links between tickets (v7, utils/ticketLinks.js): the relation seen from this ticket
const LINK_RELATIONS = { related: 'Lié', duplicate_of: 'Doublon de', has_duplicate: 'A pour doublon', blocks: 'Bloque', blocked_by: 'Bloqué par', child: 'Enfant', parent: 'Parent' };
const LINK_CHOICES = { related: 'Lié à', duplicate_of: 'Doublon de', blocks: 'Bloque', blocked_by: 'Bloqué par', child: 'Parent de', parent: 'Enfant de' };

// v12.1: a message of the conversation, by its origin: who wrote it, what they did (its colour: utils/messageColors.js)
const MESSAGE_KIND = {
  user: { verb: 'a écrit', avatar: 'from-violet-500 to-violet-700' },
  reply: { verb: 'a répondu', avatar: 'from-primary to-indigo-600' },
  scheduled: { verb: 'a répondu', avatar: 'from-primary to-indigo-600' },
  discord: { verb: 'a écrit sur Discord', avatar: 'from-surface-hover to-surface-elevated' },
  web: { verb: 'a ajouté une note interne', avatar: '' },
};

const DETAIL_TABS = [['conversation', 'Conversation', MessageSquare], ['travail', 'Tâches et temps', ListChecks], ['liens', 'Liens', Link2]];

// v12.1: a group of the right column (État, Demandeur…), that can be folded; hidden when it holds nothing
function SideGroup({ id, icon: Icon, title, open, onToggle, children }) {
  return (
    <section aria-labelledby={`grp-${id}`} className="rounded-2xl border border-overlay/8 bg-surface-card shadow-card overflow-hidden has-[[data-group-body]:empty]:hidden">
      <h2 id={`grp-${id}`}>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`grp-${id}-body`}
          className="w-full flex items-center gap-3 px-4 py-3 in-data-[density=compact]:py-2 text-sm font-semibold text-ink-1 hover:bg-overlay/3 transition-colors">
          <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary-light flex items-center justify-center shrink-0" aria-hidden="true"><Icon size={14} /></span>
          <span className="flex-1 text-left">{title}</span>
          <ChevronDown size={15} className={`text-ink-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h2>
      <div id={`grp-${id}-body`} data-group-body hidden={!open} className="border-t border-overlay/6 divide-y divide-overlay/6">{children}</div>
    </section>
  );
}

// v12.1: a property of the ticket in the right column: its name on the left, its value on the right
function PropRow({ label, children }) {
  return (
    <div className="px-4 py-2.5 in-data-[density=compact]:py-1.5 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 items-start">
      <span className="text-xs text-ink-3 pt-1.5">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

// pane: one of the windows side by side (pages/TicketWorkspace.jsx); onMaximize shows it alone
export default function TicketDetail({ embeddedId = null, onClose = null, pane = false, onMaximize = null }) {
  const stageList = useStages();
  const STAGES = stageOptions(stageList);
  // v12 (ROADMAP 2.1): statuses the workflow allows from here, with the reason of each refusal
  const [transitions, setTransitions] = useState(null);
  // Teams of the space (v4.2): the ticket's team, changed here
  const [teamList, setTeamList] = useState([]);
  useEffect(() => { api.get('/teams').then(r => setTeamList(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const { id: routeId } = useParams();
  const id = embeddedId ? String(embeddedId) : routeId;
  const embedded = !!embeddedId;
  const navigate = useNavigate();
  const goBack = () => (onClose ? onClose() : navigate('/tickets'));
  const { user } = useAuth();

  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  // Below lg the information column is a drawer
  const [infoOpen, setInfoOpen] = useState(false);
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
  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [notes, setNotes] = useState([]);
  // Unsent texts survive leaving the page (per user, server and ticket)
  const ai = useAi(); // v12: null when the AI help is off
  const draftKey = user ? `${user.id}:${user.guildId}:${id}` : null;
  const [newNote, setNewNote, noteRestored] = useDraft(draftKey && `${draftKey}:note`, { ticketId: id, kind: 'note' });
  const [savingNote, setSavingNote] = useState(false);
  const [replyText, setReplyText, replyRestored] = useDraft(draftKey && `${draftKey}:reply`, { ticketId: id, kind: 'reply' });
  const [sendingReply, setSendingReply] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [claimLoading, setClaimLoading] = useState(false);
  const [newParticipantId, setNewParticipantId] = useState('');
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [movingTicket, setMovingTicket] = useState(false);
  const [staff, setStaff] = useState([]);
  const [assigneeToAdd, setAssigneeToAdd] = useState('');
  const [composeMode, setComposeMode] = useState('reply');
  // v12.1: in a window side by side, the reply box opens on demand (two buttons) to leave room to the conversation
  // v12.2: on a phone the reply box starts folded (a « Répondre » bar), so that the conversation has the room
  const [composerOpen, setComposerOpen] = useState(() => !pane && !(typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches));
  // An extension's panel asks to insert a text in the reply (v7, components/ExtensionPanels.jsx)
  const insertFromExtension = useCallback(text => { setComposeMode('reply'); setReplyText(v => (v ? `${v}\n${text}` : text)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [grades, setGrades] = useState([]);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [ticketTags, setTicketTags] = useState([]);
  const [allTags, setAllTags] = useState([]);
  const [userHistory, setUserHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showReopenModal, setShowReopenModal] = useState(false);
  const reopenRef = useDialog(() => setShowReopenModal(false), { open: showReopenModal });
  const historyRef = useDialog(() => setShowHistory(false), { open: showHistory });
  const [reopenReason, setReopenReason] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [subjectInput, setSubjectInput] = useState('');
  const [savingSubject, setSavingSubject] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateScope, setNewTemplateScope] = useState('personal');
  const [newTemplateActions, setNewTemplateActions] = useState({});
  const [linkTemplateSubject, setLinkTemplateSubject] = useState(true);
  const [linkTemplateOrg, setLinkTemplateOrg] = useState(false); // v11: for this ticket's organisation only
  const [savingTemplate, setSavingTemplate] = useState(false);

  const templatesRef = useRef(null);
  const bottomRef = useRef(null);

  const ticketId = parseInt(id);

  const loadTicket = useCallback(() => {
    api.get(`/tickets/${id}`)
      .then(r => setTicket(r.data))
      .catch(() => toast.error('Ticket introuvable'))
      .finally(() => setLoading(false));
  }, [id]);

  const loadNotes = useCallback(() => {
    api.get(`/tickets/${id}/notes`).then(r => setNotes(r.data)).catch(() => {});
  }, [id]);

  // v12.4: messages of the requester translated by the AI, when the space turned it on
  const translated = useTranslations(ai, id, notes, !!ticket && String(ticket.id) === String(id) && (user?.role === 'fondateur' || !!user?.permissions?.includes('reply_ticket')) && ticket.visibility_grade_id !== -1 && !ticket.anonymized_at);

  // Files kept on the server (e-mails, member space), shown under their message
  const [emailFiles, setEmailFiles] = useState([]);
  useEffect(() => {
    if (!ticket?.id) { setEmailFiles([]); return; }
    api.get(`/tickets/${id}/attachments`).then(r => setEmailFiles(Array.isArray(r.data) ? r.data : [])).catch(() => setEmailFiles([]));
  }, [id, ticket?.id, notes.length]);
  // v12 (ROADMAP 2.6): who may open a file
  const [fileAccess, setFileAccess] = useState(null); // { id, mode, gradeIds }
  const saveFileAccess = async () => {
    if (fileAccess.mode === 'grades' && !fileAccess.gradeIds.length) return toast.error('Choisis au moins un grade');
    try {
      const { data } = await api.put(`/tickets/${id}/attachments/${fileAccess.id}/access`, { access: fileAccess.mode, gradeIds: fileAccess.gradeIds });
      setEmailFiles(list => list.map(f => (f.id === data.id ? data : f)));
      setFileAccess(null);
      toast.success('Accès à la pièce jointe enregistré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  useEffect(() => {
    loadTicket();
    loadNotes();
    api.get('/tickets/staff').then(r => setStaff(r.data)).catch(() => {});
    api.get('/grades').then(r => setGrades(r.data)).catch(() => {});
    api.get('/tags').then(r => setAllTags(r.data)).catch(() => {});
    api.get(`/tags/ticket/${id}`).then(r => setTicketTags(r.data)).catch(() => {});
    localStorage.setItem(`ticket_seen_${id}`, Date.now().toString());
  }, [loadTicket, loadNotes, id]);

  // Templates matching the ticket subject come back first, flagged `suggested`
  const ticketLoaded = !!ticket;
  useEffect(() => {
    if (!ticketLoaded) return;
    api.get('/templates', { params: { ...(ticket?.subject ? { subject: ticket.subject } : {}), ...(ticket?.organization_id ? { organizationId: ticket.organization_id } : {}) } }).then(r => setTemplates(r.data)).catch(() => {});
  }, [ticketLoaded, ticket?.subject]);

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

  // Tell colleagues I am writing (at most every 4 s while the text changes); stop when emptied
  const typingSentAt = useRef(0);
  const draft = composeMode === 'note' ? newNote : replyText;
  useEffect(() => {
    if (!ticketId) return;
    if (!draft.trim()) {
      if (typingSentAt.current) { typingSentAt.current = 0; api.post(`/tickets/${id}/typing`, { mode: composeMode, stop: true }).catch(() => {}); }
      return;
    }
    if (Date.now() - typingSentAt.current < 4000) return;
    typingSentAt.current = Date.now();
    api.post(`/tickets/${id}/typing`, { mode: composeMode }).catch(() => {});
  }, [draft, composeMode, id, ticketId]);

  // Last message seen when I started this reply (to spot a colleague answering meanwhile)
  // (null = not known yet: draft restored before the messages loaded)
  const replyStartNote = useRef(null);
  const replyWasEmpty = useRef(true);
  const lastNoteId = () => (notes.length ? notes.reduce((m, n) => Math.max(m, n.id), 0) : null);
  const replyForTicket = useRef(id);
  useEffect(() => {
    const empty = !replyText.trim();
    if (replyForTicket.current !== id) {
      // Other ticket: the loaded messages are still the previous ticket's, wait for the new ones
      replyForTicket.current = id;
      replyStartNote.current = null;
      setNotes([]);
    } else if (replyWasEmpty.current && !empty) replyStartNote.current = lastNoteId();
    replyWasEmpty.current = empty;
  }, [replyText, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (replyStartNote.current === null && !replyWasEmpty.current) replyStartNote.current = lastNoteId();
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Colleagues writing in this ticket right now: userId -> { username, mode, at }
  const [typers, setTypers] = useState({});
  useEffect(() => {
    const t = setInterval(() => setTypers(prev => {
      const fresh = Object.fromEntries(Object.entries(prev).filter(([, v]) => Date.now() - v.at < 8000));
      return Object.keys(fresh).length === Object.keys(prev).length ? prev : fresh;
    }), 2000);
    return () => clearInterval(t);
  }, []);

  // Presence: heartbeat every 20 s while the page is open, departure signal when leaving
  const [viewers, setViewers] = useState([]);
  useEffect(() => {
    if (!ticketId) return;
    let alive = true;
    const beat = () => api.post(`/tickets/${ticketId}/presence`).then(r => { if (alive) setViewers(Array.isArray(r.data?.viewers) ? r.data.viewers : []); }).catch(() => {});
    // keepalive: still delivered while the tab closes (custom header kept, unlike sendBeacon)
    const leave = () => fetch(`/api/tickets/${ticketId}/presence`, {
      method: 'POST', keepalive: true, credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ leave: true }),
    }).catch(() => {});
    beat();
    const t = setInterval(beat, 20000);
    window.addEventListener('pagehide', leave);
    return () => { alive = false; clearInterval(t); window.removeEventListener('pagehide', leave); leave(); setViewers([]); };
  }, [ticketId]);
  const otherViewers = viewers.filter(v => v.userId !== user?.id);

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

  useEffect(() => {
    if (!showTemplates) return;
    function handleClick(e) {
      if (templatesRef.current && !templatesRef.current.contains(e.target)) setShowTemplates(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showTemplates]);

  /* ── keyboard shortcuts ─────────────────────────────────────── */
  const replyRef = useRef(null);
  // v12.2: the reply box grows with its text (up to 18 lines), then scrolls
  useLayoutEffect(() => {
    const el = replyRef.current;
    if (!el?.style) return; // the visual editor grows by itself
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 360)}px`;
  }, [replyText, newNote, composeMode, composerOpen]);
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

  const changePriority = async (priority) => {
    setSaving(true);
    try {
      await api.patch(`/tickets/${id}/priority`, { priority, expected: ticket.priority ?? null });
      setTicket(t => ({ ...t, priority }));
      toast.success('Priorité mise à jour');
    } catch (err) { if (!fieldConflict(err)) toast.error('Erreur lors de la mise à jour'); }
    finally { setSaving(false); }
  };

  const changeStatus = async (status) => {
    // Closing with steps left in a procedure asks first
    const left = procedures.reduce((n, p) => n + (p.total - p.done), 0);
    if (status === 'closed' && left > 0 && !await confirmToast(`Il reste ${left} étape(s) de procédure non cochée(s). Fermer quand même ?`)) return;
    setActionLoading(true);
    try {
      await api.patch(`/tickets/${id}/status`, { status });
      setTicket(t => ({ ...t, status }));
      toast.success(status === 'closed' ? 'Ticket fermé' : 'Ticket réouvert');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setActionLoading(false); }
  };

  // v12 (ROADMAP 4.10): the server refuses a message that holds a secret until the person chooses: a link
  // that opens once (reply), masked (note), or as it is. → the answer, or {} when they go back to edit
  const [secretAsk, setSecretAsk] = useState(null); // { types, internal, resolve }
  const withSecrets = async (internal, send) => {
    try { return await send({}); }
    catch (err) {
      const types = err.response?.status === 409 && err.response.data?.secret?.types;
      if (!types) throw err;
      const choice = await new Promise(resolve => setSecretAsk({ types, internal, resolve }));
      setSecretAsk(null);
      return choice ? send({ secrets: choice }) : {};
    }
  };

  const addNote = async () => {
    if (!newNote.trim()) return;
    setSavingNote(true);
    try {
      const { data } = await withSecrets(true, extra => api.post(`/tickets/${id}/notes`, { content: newNote.trim(), ...extra }));
      if (!data) return;
      setNewNote('');
      if (data.mentioned?.length) toast.success(`${data.mentioned.length} personne(s) mentionnée(s) prévenue(s)`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSavingNote(false); }
  };

  // @mentions in internal notes: suggestions while typing "@abc" — staff members, grades and teams
  // ("@Chef support" notifies every member of that grade; v12: "@Support N2" every member of that team)
  const mentionQuery = composeMode === 'note' ? (/(?:^|\s)@([\w.]{0,32})$/.exec(newNote)?.[1] ?? null) : null;
  const mentionMatches = mentionQuery === null ? [] : [
    ...staff.filter(m => m.user_id !== user?.id && m.username?.toLowerCase().startsWith(mentionQuery.toLowerCase()))
      .map(m => ({ key: `u${m.user_id}`, label: m.username })),
    ...grades.filter(g => g.name?.toLowerCase().startsWith(mentionQuery.toLowerCase()))
      .map(g => ({ key: `g${g.id}`, label: g.name, grade: true })),
    ...teamList.filter(tm => tm.name?.toLowerCase().startsWith(mentionQuery.toLowerCase()))
      .map(tm => ({ key: `t${tm.id}`, label: tm.name, team: true })),
  ].slice(0, 8);
  const insertMention = (label) => {
    setNewNote(n => n.replace(/@([\w.]{0,32})$/, `@${label} `));
    replyRef.current?.focus();
  };

  // Real file sent with the reply (8 Mo max): attached to the member's DM and the channel
  const [replyFile, setReplyFile] = useState(null);
  const [macroTpl, setMacroTpl] = useState(null);
  const fileInputRef = useRef(null);
  const acceptFile = (f) => {
    if (!f) return false;
    if (f.size > 8 * 1024 * 1024) { toast.error('Fichier trop volumineux (8 Mo max)'); return false; }
    if (composeMode !== 'reply') setComposeMode('reply'); // files go with a reply to the member
    setReplyFile(f);
    return true;
  };
  const pickFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    acceptFile(f);
  };
  // Screenshot pasted (Ctrl+V) or file dropped on the reply area
  const pasteFile = (e) => {
    // Copied text (even with an image, e.g. from a document) is pasted as text, as usual
    if (e.clipboardData?.types?.includes('text/plain')) return;
    const item = [...(e.clipboardData?.items || [])].find(i => i.kind === 'file');
    const f = item?.getAsFile();
    if (!f) return;
    e.preventDefault();
    const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    const named = f.name && f.name !== 'image.png' ? f : new File([f], `capture-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`, { type: f.type });
    if (acceptFile(named)) toast.success('Capture jointe à la réponse');
  };
  const [dragOver, setDragOver] = useState(false);
  const dropFile = (e) => {
    e.preventDefault();
    setDragOver(false);
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length > 1) toast('Un seul fichier par réponse : le premier est joint');
    acceptFile(files[0]);
  };
  const [preview, setPreview] = useState(false);

  // v12.3: « Annuler l'envoi » — the reply waits a few seconds in this page (Profil → Affichage). Leaving the
  // ticket sends it at once; closing the page asks first, and the draft is still there.
  const undoDelay = displayPrefs.undoSend ?? 5;
  const [heldFor, setHeldFor] = useState(0);
  const held = useRef(null);
  const shownId = useRef(id);
  const holdSend = () => {
    if (!undoDelay) return true;
    return new Promise(resolve => {
      let left = undoDelay;
      const done = ok => { clearInterval(held.current?.timer); held.current = null; setHeldFor(0); resolve(ok); };
      held.current = { done, timer: setInterval(() => { left -= 1; if (left <= 0) done(true); else setHeldFor(left); }, 1000) };
      setHeldFor(left);
    });
  };
  useEffect(() => {
    shownId.current = id;
    return () => { shownId.current = null; held.current?.done(true); };
  }, [id]);
  useEffect(() => {
    if (!heldFor) return undefined;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [heldFor]);
  const visual = displayPrefs.editor !== 'markdown';
  const editorSwitch = (
    <button type="button" onClick={() => updateDisplayPrefs({ editor: visual ? 'markdown' : 'visual' }, { delay: 0 }).catch(() => {})}
      title={visual ? 'Écrire avec les signes du Markdown (**gras**)' : 'Voir la mise en forme pendant l\'écriture'}
      className="ml-auto px-2 py-1 rounded-md text-[11px] text-ink-3 hover:text-ink-1 hover:bg-overlay/6">{visual ? 'Passer en Markdown' : 'Passer en éditeur visuel'}</button>
  );

  const sendReply = async () => {
    if (!replyText.trim() && !replyFile) return false;
    let sent = false;
    // Avoid double answers: a colleague replied since I started writing, or is writing a reply now
    const since = replyStartNote.current ?? Infinity;
    const answered = notes.filter(n => n.id > since && STAFF_REPLY_SOURCES.has(n.source) && n.author_id !== user?.id);
    const writing = Object.values(typers).filter(t => t.mode === 'reply').map(t => t.username);
    if (answered.length && !await confirmToast(`${answered.at(-1).author_tag} a répondu au membre pendant que tu écrivais. Envoyer quand même ?`)) return false;
    if (!answered.length && writing.length && !await confirmToast(`${writing.join(', ')} ${writing.length > 1 ? 'écrivent' : 'écrit'} aussi une réponse. Envoyer quand même ?`)) return false;
    setSendingReply(true);
    // v12.3: a few seconds to call it back; nothing has left yet, and the text stays in the box
    if (!(await holdSend())) { setSendingReply(false); return false; }
    const clearReply = () => { if (draftKey) dropDraft(`${draftKey}:reply`); if (shownId.current === id) setReplyText(''); };
    // v12: the server checks too — messages that came after the last one shown (a live update may
    // have been missed): it asks, and « Envoyer quand même » sends with force (utils/ticketEditGuard.js)
    const lastSeen = notes.reduce((m, n) => (Number.isInteger(n.id) && n.id > m ? n.id : m), 0);
    const post = force => withSecrets(false, extra => postReply({ ...(force ? { force: true } : { since: lastSeen }), ...extra }));
    const postReply = async guard => {
      if (macroTpl && !replyFile) {
        const { data } = await api.post(`/tickets/${id}/apply-template`, { templateId: macroTpl.id, content: replyText.trim(), anonymous, ...guard });
        setMacroTpl(null);
        clearReply();
        toast.success(['Réponse envoyée', ...data.applied].join(' · '));
        data.warnings.forEach(w => toast.error(w, { duration: 6000 }));
        loadTicket();
        sent = true;
        return {};
      }
      if (replyFile) {
        const form = new FormData();
        form.append('file', replyFile);
        if (replyText.trim()) form.append('content', replyText.trim());
        form.append('anonymous', anonymous ? 'true' : 'false');
        for (const [k, v] of Object.entries(guard)) form.append(k, String(v));
        await api.post(`/tickets/${id}/reply-file`, form);
        setReplyFile(null);
      } else {
        await api.post(`/tickets/${id}/reply`, { content: replyText.trim(), anonymous, ...guard });
      }
      clearReply();
      toast.success('Réponse envoyée');
      sent = true;
      return {};
    };
    try { await post(false); }
    catch (err) {
      const c = err.response?.status === 409 && err.response.data?.conflict;
      if (c?.field === 'reply' && c.notes?.length) {
        loadTicket();
        const last = c.notes.at(-1);
        if (await confirmToast(`${last.author_tag} a écrit pendant que tu rédigeais. Envoyer quand même ?`)) {
          try { await post(true); } catch (err2) { toast.error(err2.response?.data?.error || 'Erreur'); }
        }
      } else toast.error(err.response?.data?.error || 'Erreur');
    }
    finally { setSendingReply(false); }
    return sent;
  };

  const addAssignee = async (userId) => {
    if (!userId) return;
    const target = staff.find(s => s.user_id === userId);
    if (target && userId !== user?.id && (target.vacation_mode || target.availability === 'away')
        && !await confirmToast(`${target.username} est ${availabilityLabel(target).toLowerCase()}. L'attribuer quand même ?`)) return;
    setClaimLoading(true);
    try {
      const { data } = await api.post(`/tickets/${id}/assignees`, { user_id: userId });
      setTicket(t => ({ ...t, assignees: data.assignees }));
      setAssigneeToAdd('');
      toast.success(userId === user?.id ? 'Tu es assigné au ticket' : 'Membre assigné');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setClaimLoading(false); }
  };
  // More shortcuts (v5.4): a = take it, s = status, . / , = next / previous open ticket, ? = help
  const [showKeys, setShowKeys] = useState(false);
  const shortcutState = useRef({});
  shortcutState.current = { ticket, user, addAssignee };
  // v12.2: also a button (« Ticket suivant ») besides the . and , keys
  const neighbour = useCallback(async step => {
    const { ticket: t } = shortcutState.current;
    if (!t) return;
    const { data: list } = await api.get('/tickets', { params: { status: 'open', page: 1 } }).catch(() => ({ data: { tickets: [] } }));
    const ids = (list.tickets || []).map(x => x.id);
    const i = ids.indexOf(t.id);
    const next = ids[i === -1 ? 0 : i + step];
    if (next && next !== t.id) navigate(`/tickets/${next}`);
    else toast('Pas d\'autre ticket ouvert dans ce sens', { icon: 'ℹ️' });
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

  // Opened from the « Prendre » button of a Teams card: asked once
  const claimAsked = useRef(false);
  useEffect(() => {
    if (!wantsClaim || claimAsked.current || !ticket || !user?.id || ticket.status !== 'open') return;
    claimAsked.current = true;
    if ((ticket.assignees || []).some(a => a.user_id === user.id)) return;
    confirmToast(`Prendre le ticket #${ticket.id} ?`).then(ok => ok && addAssignee(user.id));
  }, [wantsClaim, ticket, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const removeAssignee = async (userId) => {
    setClaimLoading(true);
    try {
      const { data } = await api.delete(`/tickets/${id}/assignees/${userId}`);
      setTicket(t => ({ ...t, assignees: data.assignees }));
      toast.success(userId === user?.id ? 'Tu t\'es retiré du ticket' : 'Membre retiré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setClaimLoading(false); }
  };

  const addParticipant = async () => {
    if (!newParticipantId.trim()) return;
    setAddingParticipant(true);
    try {
      const { data } = await api.post(`/tickets/${id}/participants`, { discord_id: newParticipantId.trim() });
      setTicket(t => ({ ...t, participants: [...(t.participants || []), data] }));
      setNewParticipantId('');
      toast.success(`${data.tag} ajouté`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setAddingParticipant(false); }
  };

  const removeParticipant = async (userId) => {
    try {
      await api.delete(`/tickets/${id}/participants/${userId}`);
      setTicket(t => ({ ...t, participants: t.participants.filter(p => p.id !== userId) }));
      toast.success('Participant retiré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // Custom fields (editable by the staff)
  const [fieldEdits, setFieldEdits] = useState({});
  // v12.3: a field someone else changed meanwhile is shown before it is replaced
  const saveFields = async () => {
    const put = expected => api.put(`/tickets/${id}/fields`, { values: fieldEdits, ...(expected ? { expected } : {}) });
    try {
      const shown = Object.fromEntries(Object.keys(fieldEdits).map(k => [k, (ticket.fields || []).find(f => String(f.id) === k)?.value ?? '']));
      const { data } = await put(shown).catch(async err => {
        const c = err.response?.status === 409 && err.response.data?.conflict;
        if (!c?.items?.length) throw err;
        const list = c.items.map(i => `${i.label} : « ${i.current || '—'} »`).join(', ');
        if (await confirmToast(`${c.by || 'Quelqu\'un'} a modifié entre-temps ${list}. Remplacer par ta saisie ?`)) return put(null);
        throw Object.assign(err, { kept: true });
      });
      setTicket(t => ({ ...t, fields: data.fields }));
      setFieldEdits({});
      toast.success('Informations enregistrées');
    } catch (err) { if (err.kept) loadTicket(); else toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // Linked tickets
  const [linkInput, setLinkInput] = useState('');
  const [linkRelation, setLinkRelation] = useState('related');
  const addLink = async () => {
    const other = parseInt(linkInput.replace('#', ''));
    if (!other) return toast.error('Numéro de ticket invalide');
    try {
      const { data } = await api.post(`/tickets/${id}/links`, { ticketId: other, relation: linkRelation });
      setTicket(t => ({ ...t, links: data.links, children: data.children }));
      setLinkInput('');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const removeLink = async (otherId) => {
    try {
      const { data } = await api.delete(`/tickets/${id}/links/${otherId}`);
      setTicket(t => ({ ...t, links: data.links, children: data.children }));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // Personal reminders on this ticket
  const [reminders, setReminders] = useState([]);
  const [reminderNote, setReminderNote] = useState('');
  useEffect(() => { api.get(`/tickets/${id}/reminders`).then(r => setReminders(r.data)).catch(() => {}); }, [id]);
  const addReminder = async (delay) => {
    try {
      const { data } = await api.post(`/tickets/${id}/reminders`, { in: delay, note: reminderNote.trim() || undefined });
      setReminders(r => [data, ...r]);
      setReminderNote('');
      toast.success(`Rappel prévu le ${fmtDate(data.remind_at, { dateStyle: 'medium', timeStyle: 'short' })}`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const removeReminder = async (rid) => {
    try { await api.delete(`/tickets/reminders/${rid}`); setReminders(r => r.filter(x => x.id !== rid)); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // v12: waiting until a date (snooze): out of the queue, back with a reminder at the date or when the requester answers
  const [snoozeAt, setSnoozeAt] = useState('');
  const snoozeUntil = async until => {
    try {
      const { data } = await api.post(`/tickets/${id}/snooze`, { until: until.toISOString() });
      toast.success(`En attente jusqu'au ${fmtDate(data.until, { dateStyle: 'medium', timeStyle: 'short' })}`);
      setSnoozeAt(''); loadTicket();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const snoozePreset = days => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(9, 0, 0, 0); snoozeUntil(d); };
  const wakeNow = async () => {
    try { await api.delete(`/tickets/${id}/snooze`); toast.success('Ticket réveillé'); loadTicket(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // Follow-up after a low rating
  const [followupText, setFollowupText] = useState('');
  const [sendingFollowup, setSendingFollowup] = useState(false);
  const sendFollowup = async () => {
    setSendingFollowup(true);
    try {
      const { data } = await withSecrets(false, extra => api.post(`/tickets/${id}/followup`, { content: followupText.trim(), ...extra }));
      if (!data) return;
      setFollowupText('');
      toast.success('Message envoyé au membre');
      loadTicket();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSendingFollowup(false); }
  };

  // Skills the ticket asks for (v7)
  const [allSkills, setAllSkills] = useState([]);
  useEffect(() => { api.get('/skills').then(r => setAllSkills(Array.isArray(r.data?.skills) ? r.data.skills : [])).catch(() => {}); }, []);
  const saveSkills = async skillIds => {
    try { const { data } = await api.put(`/tickets/${id}/skills`, { skillIds }); setTicket(t => ({ ...t, skills: data.skills })); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // Possible open duplicates (v7)
  const [duplicates, setDuplicates] = useState([]);
  useEffect(() => { api.get(`/tickets/${id}/duplicates`).then(r => setDuplicates(Array.isArray(r.data?.duplicates) ? r.data.duplicates : [])).catch(() => setDuplicates([])); }, [id]);
  const markDuplicate = async d => {
    try {
      const { data } = await api.post(`/tickets/${id}/links`, { ticketId: d.id, relation: 'duplicate_of' });
      setTicket(t => ({ ...t, links: data.links, children: data.children }));
      setDuplicates(list => list.filter(x => x.id !== d.id));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const mergeDuplicate = async d => {
    if (!await confirmToast(`Fusionner ce ticket dans #${d.id}${d.subject ? ` « ${d.subject} »` : ''} ? L'historique, les participants, les attributions et les tags y seront déplacés, puis ce ticket sera fermé.`)) return;
    try {
      await api.post(`/tickets/${id}/merge`, { into: d.id });
      toast.success(`Ticket fusionné dans #${d.id}`);
      navigate(`/tickets/${d.id}`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const dismissDuplicates = () => api.post(`/tickets/${id}/duplicates/dismiss`).then(() => setDuplicates([])).catch(err => toast.error(err.response?.data?.error || 'Erreur'));

  // Split (v9): some messages become a new ticket of the same requester
  const [splitOpen, setSplitOpen] = useState(false);
  // Merge: other open tickets of the same member
  const [mergeCandidates, setMergeCandidates] = useState(null);
  const [mergeTarget, setMergeTarget] = useState('');
  const [merging, setMerging] = useState(false);
  const loadMergeCandidates = () => api.get(`/tickets/${id}/merge-candidates`)
    .then(r => { setMergeCandidates(r.data); setMergeTarget(r.data[0] ? String(r.data[0].id) : ''); })
    .catch(err => toast.error(err.response?.data?.error || 'Erreur'));
  const mergeInto = async () => {
    const target = mergeCandidates?.find(c => String(c.id) === mergeTarget);
    if (!target) return;
    if (!await confirmToast(`Fusionner ce ticket dans #${target.id}${target.subject ? ` « ${target.subject} »` : ''} ? L'historique, les participants, les attributions et les tags y seront déplacés, puis ce ticket sera fermé et son salon supprimé.`)) return;
    setMerging(true);
    try {
      await api.post(`/tickets/${id}/merge`, { into: target.id });
      toast.success(`Ticket fusionné dans #${target.id}`);
      navigate(`/tickets/${target.id}`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setMerging(false); }
  };

  const moveTicket = async (stage) => {
    if (stage === ticket.stage) return;
    setMovingTicket(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/move`, { stage, expected: ticket.stage ?? null });
      setTicket(t => ({ ...t, stage: data.stage }));
      loadTicket(); // SLA restarts in the new stage
      toast.success(`Ticket passé en « ${data.label} »`);
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setMovingTicket(false); }
  };

  const [escalating, setEscalating] = useState(null); // null: closed; string: the reason being written
  const [keepOnEscalate, setKeepOnEscalate] = useState(false);
  const escalate = async () => {
    try {
      const { data } = await api.post(`/tickets/${id}/escalate`, { reason: escalating, keepAssignees: keepOnEscalate });
      setEscalating(null); setKeepOnEscalate(false);
      loadTicket();
      toast.success(`Escaladé au niveau ${data.team.level} : ${data.team.name}`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const changeTeam = async teamId => {
    try {
      const { data } = await api.patch(`/tickets/${id}/team`, { teamId: teamId ? Number(teamId) : null, expected: ticket.team_id ?? null });
      setTicket(t => ({ ...t, team_id: data.teamId }));
      loadTicket();
      const team = teamList.find(x => x.id === data.teamId);
      toast.success(!team ? 'Ticket retiré de son équipe' : data.assignee ? `Équipe ${team.name} : attribué automatiquement` : `Ticket confié à l'équipe ${team.name}`);
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const saveSubject = async () => {
    setSavingSubject(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/subject`, { subject: subjectInput.trim() || null, expected: ticket.subject ?? null });
      setTicket(t => ({ ...t, subject: data.subject }));
      toast.success(data.channelName ? `Titre mis à jour — salon Discord : ${data.channelName}` : 'Titre mis à jour');
      return true;
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); return false; }
    finally { setSavingSubject(false); }
  };

  // What the team knows about this member (profile: labels, pinned posts)
  const [memberSummary, setMemberSummary] = useState(null);
  useEffect(() => {
    if (!ticket?.owner_id) return;
    api.get(`/profiles/${ticket.owner_id}/summary`).then(r => setMemberSummary(Array.isArray(r.data?.pinned) ? r.data : null)).catch(() => setMemberSummary(null));
  }, [ticket?.owner_id]);

  // Procedures of the ticket's subject (checklists), kept in sync live
  const [procedures, setProcedures] = useState([]);
  useEffect(() => {
    if (!ticket) return;
    api.get(`/tickets/${id}/procedures`).then(r => setProcedures(r.data)).catch(() => setProcedures([]));
  }, [id, ticket?.subject]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleStep = async (proc, step) => {
    setProcedures(list => list.map(p => (p.id !== proc.id ? p : { ...p, steps: p.steps.map(s => (s.id === step.id ? { ...s, checked: !s.checked } : s)) })));
    try {
      const { data } = await api.put(`/tickets/${id}/procedures/${proc.id}/steps/${step.id}`, { checked: !step.checked });
      setProcedures(data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur');
      api.get(`/tickets/${id}/procedures`).then(r => setProcedures(r.data)).catch(() => {});
    }
  };

  // Closed tickets about the same problem (open tickets only, refreshed when the member writes)
  const [similar, setSimilar] = useState(null);
  const memberMsgCount = notes.filter(n => n.source === 'user').length;
  useEffect(() => {
    if (!ticket || ticket.status !== 'open') { setSimilar(null); return; }
    api.get(`/tickets/${id}/similar`).then(r => setSimilar(r.data)).catch(() => setSimilar(null));
  }, [id, ticket?.status, ticket?.subject, Math.min(memberMsgCount, 5)]); // eslint-disable-line react-hooks/exhaustive-deps
  const reuseReply = text => { setComposeMode('reply'); setReplyText(text); toast.success('Réponse reprise dans la zone de saisie : adapte-la avant d\'envoyer'); };

  const togglePin = async (note) => {
    try {
      const { data } = await api.post(`/tickets/${id}/notes/${note.id}/pin`, { pinned: !note.pinned_at });
      setNotes(n => n.map(x => (x.id === data.id ? { ...x, ...data } : x)));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const pinnedNotes = notes.filter(n => n.pinned_at).sort((a, b) => new Date(a.pinned_at) - new Date(b.pinned_at));

  const deleteNote = async (noteId) => {
    const note = notes.find(n => n.id === noteId);
    // A reply already sent is withdrawn (member's DM deleted), and stays in the history as such
    if (note?.editable && !await confirmToast('Retirer cette réponse ? Le MP sera supprimé chez le membre ; la réponse reste visible ici, marquée comme retirée.')) return;
    try {
      const { data } = await api.delete(`/tickets/${id}/notes/${noteId}`);
      if (data?.retracted) {
        setNotes(n => n.map(x => (x.id === noteId ? { ...x, deleted_at: new Date().toISOString(), editable: false } : x)));
        toast.success(data.dms?.total ? `Réponse retirée (${data.dms.done}/${data.dms.total} MP supprimé(s))` : 'Réponse retirée');
      } else {
        setNotes(n => n.filter(x => x.id !== noteId));
      }
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur lors de la suppression'); }
  };

  // Correcting a reply already sent (the member's DM is edited too) or an internal note
  const [editingNote, setEditingNote] = useState(null); // { id, text }
  const [savingEdit, setSavingEdit] = useState(false);
  const saveNoteEdit = async () => {
    if (!editingNote?.text.trim()) return;
    setSavingEdit(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/notes/${editingNote.id}`, { content: editingNote.text });
      const fresh = await api.get(`/tickets/${id}/notes`);
      setNotes(fresh.data);
      setEditingNote(null);
      toast.success(data.dms?.total ? `Réponse corrigée (${data.dms.done}/${data.dms.total} MP modifié(s))` : 'Message modifié');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSavingEdit(false); }
  };
  const canEditNote = note => !note.deleted_at && canDeleteNote(note) && can('reply_ticket') && (note.editable || note.source === 'web');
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

  const saveTemplate = async () => {
    if (!composeText.trim() || !newTemplateName.trim()) return;
    setSavingTemplate(true);
    try {
      const linked = linkTemplateSubject && ticket?.subject;
      const { data } = await api.post('/templates', {
        name: newTemplateName.trim(), content: composeText.trim(),
        subject: linked ? ticket.subject : null, scope: newTemplateScope,
        organizationId: linkTemplateOrg && ticket?.organization_id ? ticket.organization_id : null,
        actions: Object.values(newTemplateActions).some(Boolean) ? newTemplateActions : null,
      });
      setNewTemplateActions({});
      setTemplates(t => [...t, { ...data, suggested: !!linked }]);
      setNewTemplateName('');
      toast.success(newTemplateScope === 'instance' ? 'Modèle partagé avec tous les espaces' : newTemplateScope === 'shared' ? 'Modèle partagé avec le staff' : 'Modèle enregistré pour toi');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSavingTemplate(false); }
  };

  const applyTemplate = (tpl) => {
    setComposeText(resolveVars(tpl.content, ticket, user?.username));
    setShowTemplates(false);
    replyRef.current?.focus();
    // Macro: its actions run when the reply is sent (the use is counted then)
    if (tpl.actions && composeMode === 'reply') setMacroTpl(tpl);
    else api.post(`/templates/${tpl.id}/use`).catch(() => {});
  };

  const deleteTemplate = async (tplId, e) => {
    e.stopPropagation();
    try {
      await api.delete(`/templates/${tplId}`);
      setTemplates(t => t.filter(x => x.id !== tplId));
    } catch { toast.error('Erreur'); }
  };

  const loadUserHistory = async () => {
    try {
      const { data } = await api.get(`/tickets/${id}/history`);
      setUserHistory(data);
      setShowHistory(true);
    } catch { toast.error('Erreur'); }
  };

  const addTagToTicket = async (tagId) => {
    try {
      await api.post(`/tags/ticket/${id}`, { tag_id: tagId });
      const tag = allTags.find(t => t.id === tagId);
      if (tag && !ticketTags.find(t => t.id === tagId)) setTicketTags(prev => [...prev, tag]);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const removeTagFromTicket = async (tagId) => {
    try {
      await api.delete(`/tags/ticket/${id}/${tagId}`);
      setTicketTags(prev => prev.filter(t => t.id !== tagId));
    } catch { toast.error('Erreur'); }
  };

  const changeVisibility = async (gradeId) => {
    setSavingVisibility(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/visibility`, { visibility_grade_id: gradeId ? parseInt(gradeId) : null });
      setTicket(t => ({ ...t, visibility_grade_id: gradeId ? parseInt(gradeId) : null }));
      if (data.channelSync === 'missing_permissions') {
        toast.error('Visibilité mise à jour sur le dashboard, mais le salon Discord n\'a pas pu être modifié : le bot n\'a pas la permission « Gérer les rôles ».', { duration: 8000 });
      } else {
        toast.success('Visibilité mise à jour');
      }
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSavingVisibility(false); }
  };

  const canDeleteNote = (note) => user?.role === 'fondateur' || note.author_id === user?.id;

  const toggleFollow = async () => {
    try {
      const { data } = await api.post(`/tickets/${id}/follow`, { follow: !ticket.following });
      setTicket(t => ({ ...t, following: data.following }));
      toast.success(data.following ? 'Tu seras prévenu des nouveaux messages de ce ticket' : 'Tu ne suis plus ce ticket');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // v12: personal pin (top of the ticket list), « spam » (closed silently, requester blocked if asked)
  const toggleTicketPin = async () => {
    try {
      const { data } = ticket.pinned ? await api.delete(`/tickets/${id}/pin`) : await api.post(`/tickets/${id}/pin`);
      setTicket(t => ({ ...t, pinned: data.pinned }));
      toast.success(data.pinned ? 'Ticket épinglé en haut de ta liste' : 'Ticket désépinglé');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const [spamBlock, setSpamBlock] = useState(false);
  const markSpam = async () => {
    if (!await confirmToast(spamBlock ? 'Marquer ce ticket comme spam et bloquer le demandeur ? Il sera fermé sans message au demandeur.' : 'Marquer ce ticket comme spam ? Il sera fermé sans message au demandeur.')) return;
    try {
      const { data } = await api.post(`/tickets/${id}/spam`, { block: spamBlock });
      toast.success(data.blocked ? 'Marqué comme spam, demandeur bloqué' : 'Marqué comme spam');
      setSpamBlock(false); loadTicket();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const unmarkSpam = async () => {
    try { await api.delete(`/tickets/${id}/spam`); toast.success('Ticket retiré du spam'); loadTicket(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // v12: trash (closed tickets only, restorable from the ticket list for 30 days)
  const moveToTrash = async () => {
    if (!await confirmToast('Mettre ce ticket à la corbeille ? Il disparaît des listes, des rapports et de l\'espace membre, et reste restaurable 30 jours.')) return;
    try { await api.post(`/tickets/${id}/trash`); toast.success('Ticket mis à la corbeille'); goBack(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const [voiceBusy, setVoiceBusy] = useState(false);
  const openVoice = async () => {
    setVoiceBusy(true);
    try {
      const { data } = await api.post(`/tickets/${id}/voice`);
      setTicket(t => ({ ...t, voice_channel_id: data.channelId, voiceUrl: data.url }));
      toast.success('Salon vocal ouvert : le membre a reçu le lien en MP');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setVoiceBusy(false); }
  };
  const closeVoice = async () => {
    setVoiceBusy(true);
    try {
      await api.delete(`/tickets/${id}/voice`);
      setTicket(t => ({ ...t, voice_channel_id: null, voiceUrl: null }));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setVoiceBusy(false); }
  };
  // Ouvre le vocal dans l'application Discord ; repli sur le web si rien ne prend la main
  const joinVoice = (e) => {
    e.preventDefault();
    const webUrl = ticket.voiceUrl;
    let left = false;
    const onLeave = () => { left = true; };
    window.addEventListener('blur', onLeave, { once: true });
    document.addEventListener('visibilitychange', onLeave, { once: true });
    window.location.href = webUrl.replace(/^https:\/\/discord\.com\//, 'discord://-/');
    setTimeout(() => {
      window.removeEventListener('blur', onLeave);
      document.removeEventListener('visibilitychange', onLeave);
      if (!left) window.open(webUrl, '_blank', 'noopener,noreferrer');
    }, 1500);
  };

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
  // Each action is shown according to the grade permission the API checks for it
  const can         = perm => user?.role === 'fondateur' || !!user?.permissions?.includes(perm);
  const canAssign   = can('claim_ticket');
  const assignable  = staff.filter(s => !assignees.some(a => a.user_id === s.user_id));

  const composeText    = composeMode === 'note' ? newNote    : replyText;
  const setComposeText = composeMode === 'note' ? setNewNote : setReplyText;
  const composeSending = composeMode === 'note' ? savingNote : sendingReply;
  const handleSend     = composeMode === 'note' ? addNote    : sendReply;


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
  const channel = ownerKind.startsWith('mail:') ? 'E-mail' : ownerKind.startsWith('web:') ? 'Web' : { wa: 'WhatsApp', tg: 'Telegram', sms: 'SMS', tel: 'Téléphone' }[ownerKind.split(':')[0]] || 'Discord';
  // The reply box is in the conversation tab: the header buttons (and the panels that write in it) bring it back
  const openComposer = mode => { chooseTab('conversation'); setComposeMode(mode); setComposerOpen(true); setTimeout(() => replyRef.current?.focus(), 50); };

  return (
    <div ref={rootRef} data-density={dense ? 'compact' : undefined} className="flex flex-1 min-h-0 h-full overflow-hidden">
      {showKeys && <ShortcutsHelp which="ticket" onClose={() => setShowKeys(false)} />}

      {/* ── Modal: réouvrir ─────────────────────────────────── */}
      {showReopenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <div ref={reopenRef} className="bg-surface-card border border-overlay/10 rounded-2xl p-6 w-full max-w-sm
                          shadow-[0_24px_80px_rgba(0,0,0,0.8)] animate-scale-in">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-sm font-semibold text-ink-1">Réouvrir le ticket</h2>
              <button aria-label="Fermer" onClick={() => setShowReopenModal(false)}
                className="text-ink-4 hover:text-ink-2 transition-colors">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="ticketdetail-1" className="text-xs text-ink-3 mb-1.5 block">Raison (optionnel)</label>
                <textarea id="ticketdetail-1" rows={3} value={reopenReason} onChange={e => setReopenReason(e.target.value)}
                  placeholder="Raison de la réouverture..."
                  className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4
                             rounded-xl px-3.5 py-2.5 text-sm focus:outline-hidden focus:border-primary/50
                             resize-none transition-all" />
              </div>
              <div className="flex gap-2">
                <button onClick={() => setShowReopenModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-surface text-ink-2 text-sm
                             hover:bg-surface-hover transition-colors">
                  Annuler
                </button>
                <button
                  onClick={async () => {
                    setShowReopenModal(false);
                    setActionLoading(true);
                    try {
                      await api.patch(`/tickets/${id}/status`, { status: 'open' });
                      if (reopenReason.trim()) {
                        await api.post(`/tickets/${id}/notes`, { content: `Réouverture : ${reopenReason.trim()}` });
                      }
                      setTicket(t => ({ ...t, status: 'open' }));
                      setReopenReason('');
                      toast.success('Ticket réouvert');
                    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
                    finally { setActionLoading(false); }
                  }}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold
                             hover:bg-emerald-500 transition-colors disabled:opacity-50">
                  Réouvrir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: historique ───────────────────────────────── */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <div ref={historyRef} className="bg-surface-card border border-overlay/10 rounded-2xl p-6 w-full max-w-lg
                          shadow-[0_24px_80px_rgba(0,0,0,0.8)] animate-scale-in">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-sm font-semibold text-ink-1">Historique de {ticket.owner_tag}</h2>
              <button aria-label="Fermer" onClick={() => setShowHistory(false)}
                className="text-ink-4 hover:text-ink-2 transition-colors">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-1 max-h-80 overflow-y-auto">
              {userHistory.map(t => (
                <button key={t.id}
                  onClick={() => { setShowHistory(false); navigate(`/tickets/${t.id}`); }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl
                             hover:bg-overlay/4 text-left transition-colors">
                  <div className="min-w-0">
                    <span className="text-xs text-ink-4 font-mono mr-2 tabular-nums">#{t.id}</span>
                    <span className="text-sm text-ink-2">{t.subject || 'Sans sujet'}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-3">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border
                                     ${t.status === 'open'
                                       ? 'bg-primary/10 text-primary-light border-primary/20'
                                       : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'}`}>
                      {t.status === 'open' ? 'ouvert' : 'fermé'}
                    </span>
                    <span className="text-[10px] text-ink-4">{fmtDate(t.created_at)}</span>
                  </div>
                </button>
              ))}
              {userHistory.length === 0 && (
                <p className="text-sm text-ink-4 text-center py-6">Aucun ticket trouvé</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════ Left column: chat ═════════════════════ */}
      {/* With large text or on a very small screen, the whole column scrolls rather than cutting the reply box */}
      <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-x-hidden overflow-y-auto">

        {/* Header: where the ticket is, its state, and what can be done with it (v12.1) */}
        <div className={`sticky top-0 z-10 glass-dark border-b border-overlay/6 ${embedded ? 'pl-3' : 'pl-3 sm:pl-6'} pr-3 sm:pr-6 py-2.5
                        flex flex-wrap items-center gap-x-3 gap-y-2 shrink-0`}>
          {embedded && (
            <button onClick={goBack} aria-label={pane ? 'Fermer la fenêtre' : 'Fermer l\'aperçu'} title={pane ? 'Fermer la fenêtre' : undefined}
              className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6 transition-all shrink-0">
              <X size={16} />
            </button>
          )}
          {onMaximize && (
            <button onClick={onMaximize} aria-label="Afficher seul" title="Afficher seul"
              className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6 transition-all shrink-0">
              <Maximize2 size={15} />
            </button>
          )}
          <nav aria-label="Fil d'Ariane" className="flex items-center gap-1.5 text-sm shrink-0">
            {!embedded && (
              <>
                <button onClick={goBack} className="font-medium text-primary-light hover:underline">Tickets</button>
                <ChevronRight size={14} className="text-ink-4" aria-hidden="true" />
              </>
            )}
            <span aria-current="page" className="font-semibold text-ink-1 tabular-nums">#{ticket.id}</span>
          </nav>
          <Badge label={ticket.status} variant={ticket.status} />
          {ticket.spam_at && <span className="text-[11px] font-semibold rounded-md border border-red-400/30 text-red-300 px-1.5 py-0.5">Spam</span>}
          <Badge label={ticket.priorityMatrix?.enabled ? LEVEL_LABELS[ticket.priority_level] || PRIORITY_LABELS[ticket.priority] : PRIORITY_LABELS[ticket.priority] || ticket.priority} variant={ticket.priority} />
          {/* Incident or request (v5.1), when the space uses types */}
          {ticket.types?.enabled && (
            <select value={ticket.ticket_type || 'request'} aria-label="Type du ticket" disabled={!can('reply_ticket')}
              onChange={async e => {
                const type = e.target.value;
                try { await api.patch(`/tickets/${ticket.id}/type`, { type, expected: ticket.ticket_type ?? null }); setTicket(x => ({ ...x, ticket_type: type })); toast.success('Type changé'); }
                catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
              }}
              className={`text-[11px] font-semibold rounded-md border px-1.5 py-0.5 bg-surface ${ticket.ticket_type === 'incident' ? 'text-red-300 border-red-400/30' : 'text-ink-2 border-overlay/10'}`}>
              <option value="incident">{ticket.types.labels.incident}</option>
              <option value="request">{ticket.types.labels.request}</option>
            </select>
          )}
          {ticket.status === 'open' && ticket.sla && <SlaBadge sla={ticket.sla} />}

          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
            <Viewers viewers={otherViewers} />
            <button onClick={toggleTicketPin} aria-pressed={!!ticket.pinned} aria-label={ticket.pinned ? 'Désépingler' : 'Épingler'}
              title={ticket.pinned ? 'Désépingler' : 'Épingler en haut de ma liste de tickets'}
              className={`${headerIcon} ${ticket.pinned ? 'bg-primary/10 text-primary-light border-primary/30' : ''}`}>
              {ticket.pinned ? <PinOff size={14} /> : <Pin size={14} />}
            </button>
            <button onClick={toggleFollow} aria-pressed={!!ticket.following} aria-label={ticket.following ? 'Suivi' : 'Suivre'}
              title={ticket.following ? 'Ne plus suivre ce ticket' : 'Suivre : être prévenu des nouveaux messages sans en être responsable'}
              className={`${headerIcon} ${ticket.following ? 'bg-primary/10 text-primary-light border-primary/30' : ''}`}>
              {ticket.following ? <BellRing size={14} /> : <Bell size={14} />}
            </button>
            <button onClick={loadUserHistory} aria-label="Historique du membre" title="Historique du membre" className={headerIcon}>
              <History size={14} />
            </button>
            {ticket.status === 'open' && can('reply_ticket') && (ticket.voiceUrl ? (
              <span className="flex items-center rounded-lg border border-emerald-500/30 bg-emerald-500/8 text-xs font-medium">
                <a href={ticket.voiceUrl} onClick={joinVoice} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-2.5 py-2 text-emerald-300 hover:text-ink-1">
                  <Volume2 size={14} /> <span className="hidden xl:inline">Rejoindre le vocal</span>
                </a>
                <button onClick={closeVoice} disabled={voiceBusy} aria-label="Fermer le salon vocal" title="Fermer le salon vocal"
                  className="px-2 py-2 border-l border-emerald-500/30 text-ink-3 hover:text-red-400 disabled:opacity-50"><X size={12} /></button>
              </span>
            ) : (
              <button onClick={openVoice} disabled={voiceBusy} aria-label="Ouvrir un salon vocal" title="Salon vocal temporaire avec le membre (supprimé à la fermeture du ticket)"
                className={`${headerIcon} disabled:opacity-50`}>
                <Volume2 size={14} />
              </button>
            ))}
            <a href={`/api/tickets/${id}/pdf`} target="_blank" rel="noopener noreferrer" aria-label="PDF" title="PDF" className={headerIcon}>
              <FileText size={14} />
            </a>
            <span className="w-px h-6 bg-overlay/8 mx-1 hidden sm:block" aria-hidden="true" />
            {ticket.status === 'open' && can('reply_ticket') && (
              <>
                <button onClick={() => openComposer('reply')}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-primary-light transition-colors">
                  <Reply size={14} /> Répondre
                </button>
                <button onClick={() => openComposer('note')} className={headerBtn}>
                  <Lock size={13} /> <span className={pane ? 'sr-only' : 'sr-only sm:not-sr-only'}>Ajouter une note</span>
                </button>
              </>
            )}
            {ticket.status === 'open' && can('close_ticket') && (
              <button onClick={() => changeStatus('closed')} disabled={actionLoading} className={`${headerBtn} hover:text-red-400 disabled:opacity-50`}>
                <CheckCircle2 size={13} /> <span className={pane ? 'sr-only' : 'sr-only sm:not-sr-only'}>{actionLoading ? 'En cours...' : 'Fermer le ticket'}</span>
              </button>
            )}
            {ticket.status === 'closed' && can('close_ticket') && (
              <button onClick={() => setShowReopenModal(true)} disabled={actionLoading} className={`${headerBtn} text-emerald-400 disabled:opacity-50`}>
                {actionLoading ? 'En cours...' : 'Réouvrir le ticket'}
              </button>
            )}
            <button onClick={() => setInfoOpen(true)} aria-label="Infos du ticket" aria-expanded={infoOpen}
              className={`${embedded ? '' : 'lg:hidden '}${headerBtn}`}>
              <PanelRight size={13} /> <span className={pane ? 'sr-only' : 'sr-only sm:not-sr-only'}>Infos</span>
            </button>
            {!embedded && (
              <button onClick={() => neighbour(1)} title="Ticket ouvert suivant (touche .)" className={headerBtn}>
                <span className="sr-only xl:not-sr-only">Ticket suivant</span> <ChevronsRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Title, requester and tabs stay in view: only the content of the tab scrolls (v12.1) */}
        <div className="shrink-0 px-3 sm:px-6 pt-4 space-y-3">
          {/* Title and requester (v12.1): what the ticket is about, who asked, when and by which channel */}
          <div className="flex items-start gap-3.5">
            <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${isIncident ? 'bg-red-500/12 text-red-400' : 'bg-primary/12 text-primary-light'}`} aria-hidden="true">
              {isIncident ? <AlertTriangle size={20} /> : <TicketIcon size={20} />}
            </span>
            <div className="min-w-0 flex-1">
              {editingTitle ? (
                <div className="flex items-center gap-1.5 max-w-xl">
                  <input type="text" value={subjectInput} autoFocus maxLength={100} aria-label="Titre du ticket"
                    onChange={e => setSubjectInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') saveSubject().then(ok => ok && setEditingTitle(false));
                      if (e.key === 'Escape') setEditingTitle(false);
                    }}
                    placeholder="Titre du ticket…"
                    className="flex-1 min-w-0 bg-surface border border-primary/40 text-ink-1 placeholder-ink-4
                               rounded-lg px-2.5 py-1.5 text-base focus:outline-hidden" />
                  <button onClick={() => saveSubject().then(ok => ok && setEditingTitle(false))} disabled={savingSubject}
                    className="p-1.5 text-emerald-400 hover:text-emerald-300 disabled:opacity-50 shrink-0" title="Enregistrer" aria-label="Enregistrer"><Check size={16} /></button>
                  <button onClick={() => setEditingTitle(false)} className="p-1.5 text-ink-4 hover:text-ink-2 shrink-0" title="Annuler" aria-label="Annuler"><X size={16} /></button>
                </div>
              ) : (
                <h1 className="text-lg font-semibold text-ink-1 leading-snug wrap-break-word">
                  {can('reply_ticket') ? (
                    <button onClick={() => { setSubjectInput(ticket.subject || ''); setEditingTitle(true); }} title="Modifier le titre"
                      className="group inline-flex items-start gap-2 text-left hover:text-primary-light">
                      {ticket.subject ? <span translate="no">{ticket.subject}</span> : <span className="italic text-ink-4">Ajouter un titre</span>}
                      <Pencil size={14} className="mt-1.5 text-ink-4 group-hover:text-primary-light shrink-0" aria-hidden="true" />
                    </button>
                  ) : ticket.subject ? <span translate="no">{ticket.subject}</span> : 'Sans sujet'}
                </h1>
              )}
              <p className="mt-1 text-sm text-ink-3 flex flex-wrap items-center gap-x-1.5">
                {ticket.owner_tag && <button onClick={loadUserHistory} title="Historique du membre" className="font-medium text-primary-light hover:underline">{ticket.owner_tag}</button>}
                {ticket.created_at && <span>{`a ouvert ce ticket le ${fmtDate(ticket.created_at, { dateStyle: 'medium', timeStyle: 'short' })}`}</span>}
                <span>{`· via ${channel}`}</span>
              </p>
            </div>
          </div>

          {/* What the ticket holds, in tabs (v12.1): the conversation, the work on it, what it is linked to */}
          <div role="tablist" aria-label="Contenu du ticket" className="flex gap-1 border-b border-overlay/8 overflow-x-auto">
            {DETAIL_TABS.map(([key, label, Icon]) => (
              <button key={key} role="tab" id={`tab-${key}`} aria-selected={tab === key} aria-controls={`panel-${key}`} tabIndex={tab === key ? 0 : -1}
                onClick={() => chooseTab(key)}
                onKeyDown={e => {
                  const i = DETAIL_TABS.findIndex(t => t[0] === key), n = DETAIL_TABS.length;
                  const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
                  if (next < 0) return;
                  e.preventDefault(); chooseTab(DETAIL_TABS[next][0]); document.getElementById(`tab-${DETAIL_TABS[next][0]}`)?.focus();
                }}
                className={`-mb-px flex items-center gap-1.5 px-3 py-2.5 text-sm whitespace-nowrap border-b-2 transition-colors
                            ${tab === key ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>
                <Icon size={14} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* Content of the open tab */}
        {/* focusable: it scrolls on its own, the keyboard must reach it even without a link inside (WCAG 2.1.1) */}
        <div tabIndex={0} className="flex-1 min-h-20 overflow-y-auto px-3 sm:px-6 py-4 space-y-5 in-data-[density=compact]:py-2 in-data-[density=compact]:space-y-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
          {tab === 'travail' && (
            <div role="tabpanel" id="panel-travail" aria-labelledby="tab-travail" className="grid gap-4 xl:grid-cols-2 items-start">
              {/* TEMPS PASSÉ */}
              <TimeTracker ticketId={ticketId} canTrack={can('reply_ticket')} open={ticket.status === 'open'} userId={user?.id}
                isFounder={user?.role === 'fondateur'} SectionTitle={SectionTitle} panelCard={tabCard} />
              {/* PROCÉDURES */}
              {procedures.map(proc => (
                <div key={proc.id} className={tabCard}>
                  <SectionTitle>Procédure · {proc.title}</SectionTitle>
                  <div className="flex items-center gap-2 mb-2.5" aria-label={`${proc.steps.filter(s => s.checked).length} étape(s) sur ${proc.total}`}>
                    <span className="flex-1 h-1.5 rounded-full bg-overlay/8 overflow-hidden">
                      <span className="block h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.round(100 * proc.steps.filter(s => s.checked).length / Math.max(1, proc.total))}%` }} />
                    </span>
                    <span className="text-[11px] text-ink-3 tabular-nums">{proc.steps.filter(s => s.checked).length}/{proc.total}</span>
                  </div>
                  <ul className="space-y-1.5">
                    {proc.steps.map(step => (
                      <li key={step.id}>
                        <label className={`flex items-start gap-2 text-xs ${can('reply_ticket') && ticket.status === 'open' ? 'cursor-pointer' : ''}`}>
                          <input type="checkbox" checked={step.checked} disabled={!can('reply_ticket') || ticket.status !== 'open'}
                            onChange={() => toggleStep(proc, step)} className="mt-0.5 accent-emerald-500" />
                          <span className={`${step.checked ? 'text-ink-3 line-through' : 'text-ink-1'}`}>
                            {step.text}
                            {step.checked && step.checked_by_tag && <span className="block text-[10px] text-ink-4 no-underline">{step.checked_by_tag} · {fmtDate(step.checked_at)}</span>}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {/* TÂCHES (v5.4) */}
              <TasksPanel ticketId={ticket.id} staff={staff} canEdit={can('reply_ticket') && ticket.status === 'open'} panelCard={tabCard} />
              {/* COÛT (v5.4) */}
              {(user?.role === 'fondateur' || user?.permissions?.includes('manage_costs')) && <CostPanel ticketId={ticket.id} panelCard={tabCard} />}
              {/* VALIDATION (v4.2) */}
              <ApprovalPanel ticketId={ticket.id} open={ticket.status === 'open'} me={user?.id} canAsk={can('reply_ticket')} isFounder={user?.role === 'fondateur'}
                stages={stageList} panelCard={tabCard} onChange={loadTicket} />
            </div>
          )}
          {tab === 'liens' && (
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
          )}

          <div role="tabpanel" id="panel-conversation" aria-labelledby="tab-conversation" hidden={tab !== 'conversation'} className={dense ? 'space-y-2' : 'space-y-4'}>
          {notes.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-20">
              <div className="w-14 h-14 rounded-2xl bg-surface-card border border-overlay/[0.07]
                              flex items-center justify-center">
                <MessageSquare size={22} className="text-ink-4" />
              </div>
              <p className="text-sm font-semibold text-ink-3">Aucun message</p>
              <p className="text-xs text-ink-4">Les messages apparaîtront ici.</p>
            </div>
          )}

          {ticket.liveChat && ticket.status === 'open' && (
            <div role="status" className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-xs ${ticket.liveChat.online ? 'border-emerald-500/30 bg-emerald-500/8 text-ink-1' : 'border-overlay/8 text-ink-3'}`}>
              <span className={`w-2 h-2 rounded-full ${ticket.liveChat.online ? 'bg-emerald-400' : 'bg-ink-4'}`} aria-hidden="true" />
              {ticket.liveChat.online ? 'Chat en direct : le visiteur est là, il lit tes réponses dans le widget' : 'Chat en direct terminé : tes réponses partent par e-mail'}
            </div>
          )}

          {ticket.visibility_grade_id === -1 && (
            <div role="status" className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/8 px-4 py-2.5 text-xs text-ink-1">
              <Lock size={13} className="text-red-400 mt-0.5 shrink-0" />
              <span><strong>Ticket confidentiel</strong> — fondateurs uniquement</span>
            </div>
          )}

          {/* Possible open duplicates of the same requester (v7, utils/openDuplicates.js) */}
          {duplicates.length > 0 && ticket.status === 'open' && (
            <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-2.5 text-xs text-ink-1 space-y-1.5">
              <p className="flex items-center gap-1.5 font-semibold"><Layers size={13} className="text-amber-400" aria-hidden="true" />Doublon possible : le demandeur a d'autres tickets ouverts sur le même sujet</p>
              {duplicates.map(d => (
                <div key={d.id} className="flex flex-wrap items-center gap-2">
                  <button onClick={() => navigate(`/tickets/${d.id}`)} className="text-primary-light hover:underline">{`#${d.id} — ${d.subject || 'Sans sujet'}`}</button>
                  <span className="text-ink-4">{d.reason === 'subject' ? 'même sujet' : `mots communs : ${d.common.join(', ')}`}</span>
                  {can('close_ticket') && can('reply_ticket') && d.canMerge && <button onClick={() => mergeDuplicate(d)} className="px-2 py-0.5 rounded-lg border border-overlay/10 hover:bg-overlay/5">{`Fusionner dans #${d.id}`}</button>}
                  {can('reply_ticket') && <button onClick={() => markDuplicate(d)} className="px-2 py-0.5 rounded-lg border border-overlay/10 hover:bg-overlay/5">{`Marquer doublon de #${d.id}`}</button>}
                </div>
              ))}
              {can('reply_ticket') && <button onClick={dismissDuplicates} className="text-ink-3 hover:text-ink-1 underline">Ce n'est pas un doublon</button>}
            </div>
          )}

          {/* Pinned internal notes: always visible at the top of the conversation */}
          {pinnedNotes.length > 0 && (
            <div className="sm:sticky top-0 z-[5] -mt-2 rounded-xl border border-amber-500/25 bg-surface-elevated/95 backdrop-blur-xs p-3 space-y-2 shadow-card">
              {pinnedNotes.map(n => (
                <div key={n.id} className="flex items-start gap-2">
                  <Pin size={12} className="text-amber-400 mt-0.5 shrink-0" />
                  <button onClick={() => document.getElementById(`note-${n.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}
                    className="min-w-0 flex-1 text-left">
                    <p translate="no" className="text-xs text-ink-1 whitespace-pre-wrap wrap-break-word line-clamp-3">{n.content}</p>
                    <p className="text-[10px] text-ink-4 mt-0.5">{n.author_tag} · épinglée par {n.pinned_by_tag}</p>
                  </button>
                  {can('reply_ticket') && (
                    <button onClick={() => togglePin(n)} aria-label="Désépingler" title="Désépingler"
                      className="text-ink-4 hover:text-ink-1 shrink-0"><PinOff size={12} /></button>
                  )}
                </div>
              ))}
            </div>
          )}

          {translated.error && <p role="status" className="text-xs text-amber-400">{`Traduction automatique impossible : ${translated.error}`}</p>}
          {notes.map((note, i) => [...conversationMarks(note, i), (() => {
            const align = getBubbleAlign(note.source);
            if (align === 'event') {
              return (
                <div key={note.id} id={`note-${note.id}`} className="flex items-center gap-3 animate-fade-in" role="note">
                  <span className="h-px flex-1 bg-overlay/8" />
                  <p className="text-[11px] text-ink-3 text-center max-w-md">
                    {note.content} <span className="text-ink-4">· {fmtDate(note.created_at)}</span>
                  </p>
                  <span className="h-px flex-1 bg-overlay/8" />
                </div>
              );
            }

            // A message is a card: who, what they did and when, then the text (v12.1)
            const isNote = align === 'center';
            const kind = MESSAGE_KIND[note.source] || MESSAGE_KIND.reply;
            const iconBtn = 'min-w-6 min-h-6 inline-flex items-center justify-center rounded-md transition-all';
            const onHover = 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100';
            return (
              <article key={note.id} id={`note-${note.id}`}
                className={`group rounded-xl border ${dense ? 'px-3 py-2' : 'px-4 py-3.5'} animate-fade-in transition-shadow ${cardClass(tones[isNote ? 'note' : note.source === 'user' ? 'user' : 'reply'])} ${isNote ? 'border-dashed' : ''}
                            ${note.deleted_at ? 'opacity-70 border-dashed' : ''}
                            ${flashNote === note.id ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-base' : ''}`}>
                <header className="flex items-start gap-3">
                  {isNote ? (
                    <span className="w-8 h-8 rounded-full bg-amber-500/15 flex items-center justify-center shrink-0" aria-hidden="true">
                      <Lock size={14} className="text-amber-400" />
                    </span>
                  ) : (
                    <DiscordAvatar authorId={note.author_id} authorAvatar={note.author_avatar} authorTag={note.author_tag} gradient={kind.avatar} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug">
                      <span className="font-semibold text-ink-1">{note.author_tag}</span>{' '}
                      <span className="text-ink-3">{kind.verb}</span>
                    </p>
                    <p className="text-xs text-ink-4 mt-0.5 tabular-nums">
                      <span>{fmtDate(note.created_at)}</span>
                      {isNote && note.edited_at && <span>{` · modifiée ${fmtDate(note.edited_at)}`}</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0 -mr-1">
                    {canEditNote(note) && editingNote?.id !== note.id && (
                      <button onClick={() => setEditingNote({ id: note.id, text: note.edit_text ?? note.content })}
                        aria-label={note.source === 'reply' ? 'Corriger la réponse' : isNote ? 'Modifier la note' : 'Modifier'}
                        title={note.source === 'reply' ? 'Corriger (le MP du membre est modifié aussi)' : 'Modifier'}
                        className={`${iconBtn} ${onHover} text-ink-4 hover:text-ink-1 hover:bg-overlay/5`}>
                        <Pencil size={13} />
                      </button>
                    )}
                    {isNote && can('reply_ticket') && (
                      <button onClick={() => togglePin(note)} aria-label={note.pinned_at ? 'Désépingler la note' : 'Épingler la note'}
                        title={note.pinned_at ? 'Désépingler' : 'Épingler en haut du ticket'}
                        className={`${iconBtn} ${note.pinned_at ? 'text-amber-400' : `${onHover} text-ink-4 hover:text-ink-1 hover:bg-overlay/5`}`}>
                        <Pin size={13} />
                      </button>
                    )}
                    {canDeleteNote(note) && !(note.source === 'reply' && note.deleted_at) && (
                      <button onClick={() => deleteNote(note.id)} aria-label={!isNote && note.editable ? 'Retirer la réponse' : 'Supprimer la note'}
                        title={!isNote && note.editable ? 'Retirer (le MP du membre est supprimé)' : 'Supprimer'}
                        className={`${iconBtn} ${onHover} text-ink-4 hover:text-red-400 hover:bg-overlay/5`}>
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </header>

                <div className="mt-2.5 sm:pl-11 space-y-2.5 min-w-0">
                  {editingNote?.id === note.id ? noteEditor(note) : (
                    <div className="text-sm text-ink-1 leading-relaxed whitespace-pre-wrap wrap-break-word">
                      <MessageContent text={note.content} />
                      {note.source === 'user' && !note.deleted_at && translated.byNote[note.id] && <MessageTranslation t={translated.byNote[note.id]} />}
                    </div>
                  )}
                    {emailFiles.some(f => f.note_id === note.id) && (
                      <ul className={`flex flex-wrap gap-2 `} aria-label="Pièces jointes du message">
                        {emailFiles.filter(f => f.note_id === note.id).map(f => {
                          // v12: a file restricted to others is only marked as such
                          if (f.restricted) return (
                            <li key={f.id} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 bg-surface text-xs text-ink-3">
                              <Lock size={12} aria-hidden="true" /> Pièce jointe restreinte
                            </li>
                          );
                          const url = `/api/tickets/${id}/attachments/${f.id}`;
                          const image = /^image\/(png|jpeg|gif|webp)$/.test(f.content_type);
                          // v12.3: an image pasted in the message is shown as the person sent it
                          if (image && Number(f.in_body)) return (
                            <li key={f.id} className="w-full">
                              <a href={`${url}?inline=1`} target="_blank" rel="noopener noreferrer" className="inline-block"><img src={`${url}?inline=1`} alt={f.filename} loading="lazy" className="max-h-80 max-w-full rounded-lg border border-overlay/10 object-contain bg-overlay/4" /></a>
                            </li>
                          );
                          return (
                            <li key={f.id} className="flex items-center gap-1">
                              <a href={url} download className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-overlay/8 bg-surface text-xs text-ink-2 hover:text-ink-1 hover:border-overlay/15" translate="no">
                                {image ? <img src={`${url}?inline=1`} alt="" className="w-10 h-10 object-cover rounded" loading="lazy" /> : <Paperclip size={12} aria-hidden="true" />}
                                <span className="truncate max-w-[10rem]">{f.filename}</span>
                                <span className="text-ink-4">{f.size >= 1048576 ? `${(f.size / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(f.size / 1024))} Ko`}</span>
                              </a>
                              {f.can_restrict && (
                                <button type="button" onClick={() => setFileAccess(a => (a?.id === f.id ? null : { id: f.id, mode: f.access || 'all', gradeIds: f.access_grade_ids || [] }))}
                                  aria-label={`Accès à la pièce jointe : ${accessSummary(f.access, f.access_grade_ids, grades, FILE_ALL_LABEL)}`} title={accessSummary(f.access, f.access_grade_ids, grades, FILE_ALL_LABEL)}
                                  aria-expanded={fileAccess?.id === f.id}
                                  className={`p-1.5 rounded-lg hover:bg-overlay/5 ${f.access && f.access !== 'all' ? 'text-amber-400' : 'text-ink-3 hover:text-ink-1'}`}>
                                  {f.access && f.access !== 'all' ? <Lock size={12} aria-hidden="true" /> : <Eye size={12} aria-hidden="true" />}
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {fileAccess && emailFiles.some(f => f.id === fileAccess.id && f.note_id === note.id) && (
                      <div className="max-w-md w-full rounded-xl border border-overlay/8 bg-surface p-3 space-y-2">
                        <AccessPicker legend="Qui peut ouvrir cette pièce jointe" mode={fileAccess.mode} gradeIds={fileAccess.gradeIds} grades={grades}
                          modes={['all', 'staff', 'grades', 'founders']} allLabel={FILE_ALL_LABEL} onChange={v => setFileAccess(a => ({ ...a, ...v }))} />
                        <p className="text-[11px] text-ink-3">Le téléchargement et l'aperçu sont refusés aux autres ; le demandeur ne la voit plus dans son espace dès qu'elle est restreinte.</p>
                        <div className="flex gap-2">
                          <button type="button" onClick={saveFileAccess} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-primary hover:bg-primary-light">Enregistrer</button>
                          <button type="button" onClick={() => setFileAccess(null)} className="px-3 py-1.5 rounded-lg text-xs text-ink-2 hover:text-ink-1 hover:bg-overlay/5">Annuler</button>
                        </div>
                      </div>
                    )}

                    <NoteSecrets ticketId={id} note={note} canRead={can('reply_ticket')} onMasked={loadNotes} />

                    {/* Edited / deleted by the member in their DMs (previous versions kept for the staff) */}
                    {(note.edited_at || note.deleted_at) && (
                      <details className={`text-[10px] px-0.5 `}>
                        <summary className={`cursor-pointer select-none font-medium ${note.deleted_at ? 'text-red-400' : 'text-amber-400'}`}>
                          {note.deleted_at
                            ? (note.source === 'reply' ? `Réponse retirée · ${fmtDate(note.deleted_at)}` : `Supprimé par le membre · ${fmtDate(note.deleted_at)}`)
                            : `Modifié · ${fmtDate(note.edited_at)}`}
                          {note.edit_history?.length ? ` · ${note.edit_history.length} version(s) précédente(s)` : ''}
                        </summary>
                        {note.edit_history?.length > 0 && (
                          <ol className="mt-1.5 space-y-1.5">
                            {[...note.edit_history].reverse().map((h, i) => (
                              <li key={i} className="rounded-lg border border-overlay/8 bg-overlay/2.5 px-2.5 py-1.5 text-left">
                                <p className="text-ink-4">Avant {fmtDate(h.at)}</p>
                                <p className="text-ink-2 whitespace-pre-wrap wrap-break-word">{h.content}</p>
                              </li>
                            ))}
                          </ol>
                        )}
                      </details>
                    )}
                </div>
              </article>
            );
          })()])}
          <div ref={bottomRef} />
          </div>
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

        {/* v12.4: WhatsApp refuses a free answer 24 h after the person's last message */}
        {tab === 'conversation' && ticket.status === 'open' && ticket.messaging && !ticket.messaging.open && (
          <div className="shrink-0 px-4 sm:px-5 py-2 border-t border-overlay/6">
            <p role="status" className="flex items-start gap-2 px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-ink-1">
              <MailWarning size={14} className="text-amber-400 mt-0.5 shrink-0" aria-hidden="true" />
              <span>Cette personne n'a pas écrit depuis plus de 24 heures : WhatsApp refusera ta réponse jusqu'à son prochain message.</span>
            </p>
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
          <div className="border-t border-overlay/6 glass-dark px-3 py-3 sm:px-5 sm:py-4 shrink-0">
            {/* Mode toggle, and (v12.2) « Réduire » to give the room back to the conversation while nothing is written */}
            <div className="flex flex-wrap items-start gap-2 mb-3">
            <div className="flex flex-wrap gap-0.5 bg-surface rounded-xl p-1 w-fit border border-overlay/6">
              <button onClick={() => setComposeMode('reply')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold
                            transition-all ${composeMode === 'reply'
                              ? 'bg-primary text-white shadow-lg shadow-primary/30'
                              : 'text-ink-3 hover:text-ink-2'}`}>
                <Reply size={11} />
                Répondre
              </button>
              <button onClick={() => setComposeMode('note')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold
                            transition-all ${composeMode === 'note'
                              ? 'bg-surface-elevated text-ink-1 shadow-xs'
                              : 'text-ink-3 hover:text-ink-2'}`}>
                <Lock size={11} />
                Note interne
              </button>
            </div>
            {!composeText && !(composeMode === 'reply' && replyFile) && (
              <button type="button" onClick={() => setComposerOpen(false)} title="Replier la zone de réponse"
                className="ml-auto flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-ink-3 hover:text-ink-1 hover:bg-overlay/6">
                <ChevronDown size={13} aria-hidden="true" /> Réduire
              </button>
            )}
            </div>

            {/* Suggested replies for this subject */}
            {!composeText && templates.some(t => t.suggested) && (
              <div className="flex items-center gap-1.5 mb-2 flex-wrap">
                <span className="flex items-center gap-1 text-[10px] text-ink-4"><Sparkles size={10} /> Suggestions</span>
                {templates.filter(t => t.suggested).slice(0, 4).map(tpl => (
                  <button key={tpl.id} onClick={() => applyTemplate(tpl)} title={resolveVars(tpl.content, ticket, user?.username)}
                    className="px-2 py-1 rounded-lg text-[11px] text-ink-2 bg-surface border border-overlay/[0.07] hover:text-ink-1 hover:border-primary/40 max-w-48 truncate">
                    {tpl.name}
                  </button>
                ))}
              </div>
            )}

            {macroTpl && composeMode === 'reply' && (
              <div className="flex items-center gap-2 mb-2 px-2.5 py-1.5 rounded-lg text-[11px] bg-amber-500/10 border border-amber-500/20 text-amber-200">
                <span className="font-semibold">Macro « {macroTpl.name} »</span>
                <span className="text-amber-200 truncate">
                  à l'envoi : {[
                    macroTpl.actions.assignSelf && 'm\'attribuer',
                    macroTpl.actions.priority && `priorité ${({ low: 'faible', normal: 'normale', urgent: 'urgente' })[macroTpl.actions.priority]}`,
                    macroTpl.actions.tagId && `tag ${allTags.find(tg => tg.id === macroTpl.actions.tagId)?.name || ''}`,
                    macroTpl.actions.stage && !macroTpl.actions.close && `étape ${STAGES.find(st => st.value === macroTpl.actions.stage)?.label}`,
                    macroTpl.actions.close && 'fermer le ticket',
                  ].filter(Boolean).join(', ')}
                </span>
                <button onClick={() => setMacroTpl(null)} className="ml-auto hover:text-ink-1" aria-label="Envoyer sans les actions"><X size={11} /></button>
              </div>
            )}

            {Object.keys(typers).length > 0 && (
              <p className="mb-2 text-[11px] text-amber-300 flex items-center gap-1.5" role="status" aria-live="polite">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                {Object.values(typers).map(t => t.username).join(', ')}{' '}
                {Object.keys(typers).length > 1 ? 'sont' : 'est'} en train d'écrire
                {Object.values(typers).every(t => t.mode === 'note') ? ' une note' : ' une réponse'} sur ce ticket
              </p>
            )}

            {/* @mention suggestions (internal notes) */}
            {mentionQuery !== null && mentionMatches.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5" role="listbox" aria-label="Mentionner un membre du staff, un grade ou une équipe">
                {mentionMatches.map(m => (
                  <button key={m.key} role="option" aria-selected="false" onClick={() => insertMention(m.label)}
                    title={m.grade ? 'Grade : prévient tous ses membres' : m.team ? 'Équipe : prévient tous ses membres' : undefined}
                    className={`px-2 py-1 rounded-lg text-[11px] bg-surface border hover:text-ink-1 hover:border-primary/40
                                ${m.grade ? 'border-violet-500/30 text-violet-300' : m.team ? 'border-sky-500/30 text-sky-300' : 'border-overlay/8 text-ink-2'}`}>
                    @{m.label}{m.grade && <span className="ml-1 text-[9px] uppercase opacity-70">grade</span>}{m.team && <span className="ml-1 text-[9px] uppercase opacity-70">équipe</span>}
                  </button>
                ))}
              </div>
            )}

            {/* Textarea (drop a file, or paste a screenshot, to attach it) */}
            <div className="relative" onDragOver={e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragOver(true); } }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); }} onDrop={dropFile}>
            {dragOver && (
              <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/60 bg-primary/10 text-sm text-primary-light pointer-events-none">
                <ImagePlus size={16} /> Dépose le fichier pour le joindre à la réponse
              </div>
            )}
            {!preview && !visual && <FormatBar textareaRef={replyRef} value={composeText} setValue={setComposeText} disabled={heldFor > 0} extra={editorSwitch} />}
            {preview ? (
              <div className="min-h-[5.5rem] max-h-72 overflow-y-auto rounded-xl border border-overlay/8 bg-[#313338]/40 px-4 py-3" aria-label="Aperçu du message sur Discord">
                {composeText.trim() ? <DiscordPreview text={composeMode === 'reply' ? resolveVars(composeText, ticket, user?.username) : composeText} />
                  : <p className="text-sm text-ink-4">Rien à prévisualiser</p>}
              </div>
            ) : visual ? (
              <Suspense fallback={<div className="min-h-[7rem]" />}>
                <VisualEditor key={`${id}:${composeMode}`} handle={replyRef} value={composeText} onChange={setComposeText} onSend={handleSend} onPasteFile={pasteFile} readOnly={heldFor > 0} extra={editorSwitch}
                  label={composeMode === 'reply' ? 'Répondre au demandeur' : 'Note interne'}
                  placeholder={composeMode === 'reply' ? 'Répondre à l\'utilisateur... (Ctrl+Entrée)' : 'Note interne (non visible par l\'utilisateur)...'}
                  className={`w-full min-h-[5.5rem] max-h-[360px] overflow-y-auto bg-surface border text-ink-1 rounded-xl px-4 py-3 text-sm focus:outline-hidden ${composeMode === 'reply' ? 'border-primary/30 focus:border-primary/60' : 'border-overlay/[0.07] focus:border-overlay/12'}`} />
              </Suspense>
            ) : (
            <textarea
              ref={replyRef}
              readOnly={heldFor > 0}
              value={composeText}
              onChange={e => setComposeText(e.target.value)}
              onPaste={pasteFile}
              onKeyDown={e => { if (formatKeys(e, composeText, setComposeText)) return; if (e.key === 'Enter' && e.ctrlKey) handleSend(); }}
              placeholder={composeMode === 'reply'
                ? 'Répondre à l\'utilisateur... (Ctrl+Entrée)'
                : 'Note interne (non visible par l\'utilisateur)...'}
              rows={3}
              maxLength={2000}
              className={`w-full bg-surface border text-ink-1 placeholder-ink-4 rounded-xl px-4 py-3
                          text-sm focus:outline-hidden resize-none transition-all
                          ${composeMode === 'reply'
                            ? 'border-primary/30 focus:border-primary/60 focus:ring-1 focus:ring-primary/20'
                            : 'border-overlay/[0.07] focus:border-overlay/12'}`}
            />
            )}
            </div>

            {heldFor > 0 && (
              <div role="status" data-undo-send className="flex flex-wrap items-center gap-3 mt-2.5 px-3 py-2 rounded-xl border border-primary/30 bg-primary/10 text-sm text-ink-1">
                <span>{`Envoi dans ${heldFor} s`}</span>
                <button type="button" onClick={() => held.current?.done(false)} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-overlay/15 hover:bg-overlay/5">Annuler l'envoi</button>
                <button type="button" onClick={() => held.current?.done(true)} className="px-3 py-1.5 rounded-lg text-xs text-ink-2 hover:text-ink-1 hover:bg-overlay/5">Envoyer maintenant</button>
              </div>
            )}

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] text-ink-4 tabular-nums">{composeText.length}/2000</span>
                <button onClick={() => setPreview(p => !p)} aria-pressed={preview} title="Voir le rendu sur Discord (gras, liens, listes…)"
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-all
                              ${preview ? 'bg-primary/10 text-primary-light border-primary/30' : 'bg-surface text-ink-3 border-overlay/[0.07] hover:text-ink-1'}`}>
                  <Eye size={11} /> {preview ? 'Modifier' : 'Aperçu'}
                </button>
                {(composeMode === 'note' ? noteRestored : replyRestored) && (
                  <span className="text-[10px] text-amber-400 font-medium">
                    Brouillon restauré ·{' '}
                    <button onClick={() => setComposeText('')} className="underline hover:text-amber-300">effacer</button>
                  </span>
                )}

                {/* Templates */}
                <div className="relative" ref={templatesRef}>
                  <button onClick={() => setShowTemplates(t => !t)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium
                               border bg-surface text-ink-3 border-overlay/[0.07]
                               hover:text-ink-1 hover:border-overlay/12 transition-all">
                    <Layers size={11} />
                    Modèles
                    <ChevronDown size={10} className={`transition-transform duration-200 ${showTemplates ? 'rotate-180' : ''}`} />
                  </button>
                  {showTemplates && (
                    <div className="absolute bottom-full mb-2 left-0 z-20 w-72 bg-surface-elevated
                                    border border-overlay/10 rounded-xl shadow-[0_8px_40px_rgba(0,0,0,0.7)]
                                    overflow-hidden animate-in">
                      <div className="max-h-52 overflow-y-auto">
                        {templates.length === 0 ? (
                          <p className="text-xs text-ink-4 p-4 text-center">Aucun modèle enregistré</p>
                        ) : [
                          ['Suggérés pour ce sujet', t => t.suggested],
                          ['Mes modèles', t => !t.suggested && t.scope === 'personal'],
                          ['Partagés avec le staff', t => !t.suggested && t.scope === 'shared'],
                          ['Tous les espaces', t => !t.suggested && t.scope === 'instance'],
                        ].map(([label, inGroup]) => {
                          const group = templates.filter(inGroup);
                          if (!group.length) return null;
                          return (
                            <div key={label}>
                              <p className="px-3.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-ink-4">{label}</p>
                              {group.map(tpl => (
                                <div key={tpl.id}
                                  className="group/tpl flex items-start gap-2 px-3.5 py-2.5
                                             hover:bg-overlay/4 border-b border-overlay/5 last:border-0
                                             transition-colors cursor-pointer"
                                  onClick={() => applyTemplate(tpl)}>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <button type="button" className="text-xs font-semibold text-ink-1 truncate text-left">{tpl.name}</button>
                                      {tpl.scope === 'personal' && tpl.suggested && (
                                        <span className="text-[9px] font-bold px-1 py-0.5 rounded-sm bg-overlay/6 text-ink-3 border border-overlay/8 shrink-0">perso</span>
                                      )}
                                      {tpl.actions && (
                                        <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/20 shrink-0">macro</span>
                                      )}
                                      {hasVars(tpl.content) && (
                                        <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-violet-500/20
                                                         text-violet-300 border border-violet-500/20 shrink-0">
                                          vars
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-ink-3 truncate mt-0.5">
                                      {resolveVars(tpl.content, ticket, user?.username)}
                                    </p>
                                    {tpl.scope !== 'personal' && !tpl.mine && (
                                      <p className="text-[9px] text-ink-4 mt-0.5">par {tpl.created_by_tag}</p>
                                    )}
                                  </div>
                                  {(tpl.editable ?? (user?.role === 'fondateur' || tpl.created_by_id === user?.id)) && (
                                    <button onClick={(e) => deleteTemplate(tpl.id, e)} title="Supprimer le modèle"
                                      className="opacity-0 group-hover/tpl:opacity-100 text-ink-4
                                                 hover:text-red-400 transition-all shrink-0 mt-0.5">
                                      <X size={11} />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                        <div className="border-t border-overlay/[0.07] px-3.5 py-2.5 space-y-2 bg-overlay/2">
                          <input type="text" placeholder="Nom du modèle..." maxLength={100}
                            value={newTemplateName} onChange={e => setNewTemplateName(e.target.value)}
                            className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4
                                       rounded-lg px-3 py-2 text-xs focus:outline-hidden focus:border-primary/50
                                       transition-all" />
                          <div className="flex gap-1 p-0.5 rounded-lg bg-surface border border-overlay/6" role="radiogroup" aria-label="Portée du modèle">
                            {[['personal', 'Pour moi'], ['shared', 'Pour tout le staff'], ...(user?.isOwner && user?.spaceMode !== 'single' ? [['instance', 'Tous les espaces']] : [])].map(([v, label]) => (
                              <button key={v} type="button" role="radio" aria-checked={newTemplateScope === v} onClick={() => setNewTemplateScope(v)}
                                className={`flex-1 py-1 rounded-md text-[11px] font-medium ${newTemplateScope === v ? 'bg-primary/15 text-ink-1' : 'text-ink-4 hover:text-ink-2'}`}>
                                {label}
                              </button>
                            ))}
                          </div>
                          <details className="text-[11px] text-ink-3">
                            <summary className="cursor-pointer select-none">Actions à l'envoi (macro)</summary>
                            <div className="mt-2 grid grid-cols-2 gap-1.5">
                              <select value={newTemplateActions.stage || ''} onChange={e => setNewTemplateActions(a => ({ ...a, stage: e.target.value || undefined }))}
                                className="bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-[11px] text-ink-1" aria-label="Étape">
                                <option value="">Étape inchangée</option>
                                {STAGES.map(st => <option key={st.value} value={st.value}>{st.label}</option>)}
                              </select>
                              <select value={newTemplateActions.priority || ''} onChange={e => setNewTemplateActions(a => ({ ...a, priority: e.target.value || undefined }))}
                                className="bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-[11px] text-ink-1" aria-label="Priorité">
                                <option value="">Priorité inchangée</option>
                                <option value="low">Faible</option><option value="normal">Normal</option><option value="urgent">Urgent</option>
                              </select>
                              <select value={newTemplateActions.tagId || ''} onChange={e => setNewTemplateActions(a => ({ ...a, tagId: e.target.value ? parseInt(e.target.value) : undefined }))}
                                className="bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-[11px] text-ink-1 col-span-2" aria-label="Tag">
                                <option value="">Aucun tag</option>
                                {allTags.map(tg => <option key={tg.id} value={tg.id}>{tg.name}</option>)}
                              </select>
                              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!newTemplateActions.assignSelf} onChange={e => setNewTemplateActions(a => ({ ...a, assignSelf: e.target.checked || undefined }))} /> M'attribuer</label>
                              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!newTemplateActions.close} onChange={e => setNewTemplateActions(a => ({ ...a, close: e.target.checked || undefined }))} /> Fermer le ticket</label>
                            </div>
                          </details>
                          {ticket?.subject && (
                            <label className="flex items-center gap-2 text-[11px] text-ink-3 cursor-pointer">
                              <input type="checkbox" checked={linkTemplateSubject} onChange={e => setLinkTemplateSubject(e.target.checked)} className="accent-primary" />
                              <span className="truncate">Suggérer sur les tickets « {ticket.subject} »</span>
                            </label>
                          )}
                          {ticket?.organization_id && newTemplateScope !== 'instance' && (
                            <label className="flex items-center gap-2 text-[11px] text-ink-3 cursor-pointer">
                              <input type="checkbox" checked={linkTemplateOrg} onChange={e => setLinkTemplateOrg(e.target.checked)} className="accent-primary" />
                              <span className="truncate">Réservé aux tickets de {ticket.organization?.name || 'cette organisation'}</span>
                            </label>
                          )}
                          <button onClick={saveTemplate}
                            disabled={!composeText.trim() || !newTemplateName.trim() || savingTemplate}
                            className="w-full py-2 text-xs rounded-lg bg-primary/10 text-primary-light
                                       border border-primary/20 hover:bg-primary/20
                                       disabled:opacity-40 transition-all font-semibold">
                            {savingTemplate ? 'Enregistrement...' : 'Enregistrer ce texte comme modèle'}
                          </button>
                        </div>
                    </div>
                  )}
                </div>

                {ai && ticket.visibility_grade_id !== -1 && <AiCompose ai={ai} ticketId={ticket.id} mode={composeMode} text={composeText} setText={setComposeText} />}

                {composeMode === 'reply' && (
                  <button onClick={() => setAnonymous(a => !a)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold
                                transition-all border ${anonymous
                                  ? 'bg-primary/10 text-primary-light border-primary/20'
                                  : 'bg-surface text-ink-3 border-overlay/[0.07] hover:text-ink-1 hover:border-overlay/12'}`}>
                    {anonymous ? <EyeOff size={11} /> : <Eye size={11} />}
                    {anonymous ? 'Anonyme' : 'Identifié'}
                  </button>
                )}
                {composeMode === 'reply' && (
                  <>
                    <input ref={fileInputRef} type="file" className="hidden" onChange={pickFile} />
                    {replyFile ? (
                      <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border bg-primary/10 text-primary-light border-primary/20 max-w-[14rem]">
                        <Paperclip size={11} className="shrink-0" />
                        <span className="truncate" title={replyFile.name}>{replyFile.name}</span>
                        <button onClick={() => setReplyFile(null)} aria-label="Retirer le fichier" className="hover:text-ink-1"><X size={11} /></button>
                      </span>
                    ) : (
                      <button onClick={() => fileInputRef.current?.click()} title="Joindre un fichier (8 Mo max) — ou colle une capture, ou glisse un fichier sur la zone de texte"
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border bg-surface text-ink-3 border-overlay/[0.07] hover:text-ink-1 hover:border-overlay/12">
                        <Paperclip size={11} /> Fichier
                      </button>
                    )}
                    {!replyFile && <Recorder onFile={acceptFile} onError={msg => toast.error(msg)} />}
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
              {composeMode === 'reply' && ticket.status === 'open' && can('close_ticket') && (
                <button onClick={async () => { if (await sendReply()) await changeStatus('closed'); }}
                  disabled={(!composeText.trim() && !replyFile) || composeSending || actionLoading} title="Envoyer la réponse puis fermer le ticket"
                  className="flex items-center gap-1.5 py-2 px-3 text-xs rounded-xl font-semibold border border-overlay/10 text-ink-2 hover:text-ink-1 hover:bg-overlay/5 transition-all disabled:opacity-40">
                  <CheckCircle2 size={12} aria-hidden="true" /> Envoyer et fermer
                </button>
              )}
              <button onClick={handleSend} disabled={(!composeText.trim() && !(composeMode === 'reply' && replyFile)) || composeSending}
                className={`flex items-center gap-2 py-2 px-4 text-xs rounded-xl text-white font-semibold
                            transition-all disabled:opacity-40 ${composeMode === 'reply'
                              ? 'bg-primary hover:bg-primary-light shadow-lg shadow-primary/25'
                              : 'bg-surface-elevated hover:bg-surface-hover border border-overlay/10'}`}>
                <Send size={12} />
                {composeSending ? 'Envoi...' : composeMode === 'reply' ? 'Envoyer' : 'Ajouter'}
              </button>
              </div>
            </div>
          </div>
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
            </dl>
          </section>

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
                <SectionTitle>Étape</SectionTitle>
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
                    Dans cette étape depuis {fmtMinutes(Math.max(0, Math.floor((Date.now() - new Date(ticket.stage_changed_at).getTime()) / 60000)))}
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
                {ticket.contract && <p className={`text-[11px] mt-1 ${ticket.contract.percent >= 100 ? 'text-red-400' : 'text-ink-3'}`}>{`Contrat « ${ticket.contract.name} » · ${contractBalance(ticket.contract)}`}</p>}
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

          <SideGroup id="proprietes" icon={SlidersHorizontal} title="Propriétés" open={!closedGroups.includes('proprietes')} onToggle={() => toggleGroup('proprietes')}>
            {/* PRIORITÉ — urgency × impact when the space uses the matrix (v5.1) */}
            {ticket.priorityMatrix?.enabled ? (
              <div className={panelCard}>
                <SectionTitle>Priorité</SectionTitle>
                <p className={`text-sm font-semibold mb-2 ${LEVEL_CLS[ticket.priority_level] || 'text-ink-1'}`}>{LEVEL_LABELS[ticket.priority_level] || '—'}{ticket.priority_forced ? ' (forcée)' : ''}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {[['urgency', 'Urgence', URGENCY_LABELS], ['impact', 'Impact', IMPACT_LABELS]].map(([key, label, labels]) => (
                    <label key={key} className="text-[11px] text-ink-3">{label}
                      <select value={ticket[key] || ''} disabled={saving || ticket.status !== 'open' || !can('reply_ticket')} aria-label={label}
                        onChange={async e => {
                          try { const r = await api.patch(`/tickets/${ticket.id}/priority-matrix`, { [key]: e.target.value ? Number(e.target.value) : null, level: null }); setTicket(x => ({ ...x, ...r.data, priority_forced: 0 })); }
                          catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
                        }}
                        className="mt-0.5 w-full bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-xs text-ink-1">
                        <option value="">—</option>
                        {Object.entries(labels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
                <label className="block text-[11px] text-ink-3 mt-1.5">Forcer la priorité
                  <select value={ticket.priority_forced ? String(ticket.priority_level) : ''} disabled={saving || ticket.status !== 'open' || !can('reply_ticket')} aria-label="Forcer la priorité"
                    onChange={async e => {
                      try { const r = await api.patch(`/tickets/${ticket.id}/priority-matrix`, { level: e.target.value ? Number(e.target.value) : null }); setTicket(x => ({ ...x, ...r.data, priority_forced: e.target.value ? 1 : 0 })); }
                      catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
                    }}
                    className="mt-0.5 w-full bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-xs text-ink-1">
                    <option value="">Non : urgence × impact</option>
                    {Object.entries(LEVEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
              </div>
            ) : (
            <PropRow label="Priorité">
              <div className="flex flex-wrap gap-1">
                {['low', 'normal', 'urgent'].map(p => (
                  <button key={p} onClick={() => changePriority(p)}
                    disabled={saving || ticket.priority === p || ticket.status !== 'open' || !can('reply_ticket')}
                    className={`flex-1 py-1.5 px-1.5 text-[11px] rounded-lg font-semibold transition-all
                                disabled:cursor-not-allowed border ${ticket.priority === p
                                  ? PRIORITY_ACTIVE[p]
                                  : 'bg-surface text-ink-3 border-overlay/6 hover:bg-surface-hover hover:text-ink-1 hover:border-overlay/10'}`}>
                    {PRIORITY_LABELS[p]}
                  </button>
                ))}
              </div>
            </PropRow>
            )}
            {/* ÉQUIPE (v4.2) */}
            {ticket.status === 'open' && teamList.length > 0 && (
              <PropRow label="Équipe">
                <select value={ticket.team_id || ''} onChange={e => changeTeam(e.target.value)} disabled={!can('claim_ticket')} aria-label="Équipe du ticket"
                  className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs disabled:opacity-60">
                  <option value="">Aucune équipe</option>
                  {teamList.map(t => <option key={t.id} value={t.id}>{t.name}{t.level ? ` · niveau ${t.level}` : ''}{t.assignMode !== 'none' ? ' · attribution auto' : ''}</option>)}
                </select>
                {/* Support levels (v7): to the team of the next level, with a reason */}
                {ticket.nextLevel && can('claim_ticket') && (escalating === null ? (
                  <button onClick={() => setEscalating('')} className="mt-2 w-full py-1.5 px-3 text-xs rounded-lg font-medium border border-overlay/8 text-ink-2 hover:text-ink-1 hover:bg-overlay/4">
                    {`Escalader au niveau ${ticket.nextLevel.level} (${ticket.nextLevel.name})`}
                  </button>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    <textarea value={escalating} onChange={e => setEscalating(e.target.value)} rows={2} maxLength={500} placeholder="Motif de l'escalade (noté au journal)" aria-label="Motif de l'escalade"
                      className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs" />
                    <label className="flex items-center gap-1.5 text-[11px] text-ink-3"><input type="checkbox" checked={keepOnEscalate} onChange={e => setKeepOnEscalate(e.target.checked)} className="accent-primary" />Garder les personnes attribuées</label>
                    <div className="flex gap-1.5">
                      <button onClick={escalate} disabled={!escalating.trim()} className="flex-1 py-1.5 text-xs rounded-lg bg-primary text-white disabled:opacity-50">Escalader</button>
                      <button onClick={() => setEscalating(null)} className="px-3 py-1.5 text-xs rounded-lg border border-overlay/8 text-ink-3">Annuler</button>
                    </div>
                  </div>
                ))}
              </PropRow>
            )}
            {/* ATTRIBUÉ À */}
            <PropRow label="Attribué à">
              {assignees.length === 0 ? (
                <p className="text-xs text-ink-4 italic pt-1.5 mb-2">Personne — ticket libre</p>
              ) : (
                <ul className="space-y-1.5 mb-2">
                  {assignees.map(a => (
                    <li key={a.user_id} className="flex items-center gap-2 rounded-lg bg-overlay/3 border border-overlay/6 px-2.5 py-1.5">
                      {a.avatar
                        ? <img src={`https://cdn.discordapp.com/avatars/${a.user_id}/${a.avatar}.webp?size=32`} alt="" className="w-5 h-5 rounded-full shrink-0" />
                        : <Users size={13} className="text-ink-3 shrink-0" />}
                      <span className="text-xs text-ink-1 truncate flex-1">{a.username}{a.user_id === user?.id && <span className="text-ink-4"> (toi)</span>}</span>
                      {ticket.status === 'open' && canAssign && (
                        <button onClick={() => removeAssignee(a.user_id)} disabled={claimLoading} title="Retirer"
                          className="text-ink-4 hover:text-red-400 disabled:opacity-50 shrink-0"><X size={12} /></button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {ticket.status === 'open' && canAssign && (
                <div className="space-y-1.5">
                  {!amAssigned && (
                    <button onClick={() => addAssignee(user.id)} disabled={claimLoading}
                      className="w-full py-2 px-3 text-xs rounded-xl font-semibold border bg-emerald-500/10 text-emerald-400
                                 border-emerald-500/20 hover:bg-emerald-500/20 transition-all disabled:opacity-50">
                      M'attribuer le ticket
                    </button>
                  )}
                  {assignable.length > 0 && (
                    <div className="flex gap-1.5">
                      <Select className="flex-1 min-w-0" value={assigneeToAdd} onChange={setAssigneeToAdd}
                        placeholder="Attribuer à…"
                        options={[{ value: '', label: 'Attribuer à…' }, ...assignable.map(s => ({ value: s.user_id, label: `${s.username} · ${availabilityLabel(s)}` }))]} />
                      <button onClick={() => addAssignee(assigneeToAdd)} disabled={!assigneeToAdd || claimLoading} title="Attribuer" aria-label="Attribuer"
                        className="p-2 rounded-xl bg-surface border border-overlay/[0.07] text-ink-3 hover:text-ink-1
                                   hover:bg-surface-hover transition-all disabled:opacity-50 shrink-0">
                        <UserPlus size={14} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </PropRow>
            {/* TAGS */}
            <PropRow label="Tags">
              <div className="flex flex-wrap gap-1.5 mb-2 pt-1">
                {ticketTags.map(tag => (
                  <span key={tag.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold border"
                    style={{ backgroundColor: `${tag.color}18`, color: tag.color, borderColor: `${tag.color}35` }}>
                    {tag.name}
                    {can('reply_ticket') && (
                      <button aria-label={`Retirer le tag « ${tag.name} »`} onClick={() => removeTagFromTicket(tag.id)}
                        className="ml-0.5 hover:opacity-70 transition-opacity">
                        <X size={9} />
                      </button>
                    )}
                  </span>
                ))}
                {ticketTags.length === 0 && <span className="text-xs text-ink-4 italic">Aucun tag</span>}
              </div>
              {can('reply_ticket') && allTags.filter(t => !ticketTags.find(tt => tt.id === t.id)).length > 0 && (
                <select defaultValue=""
                  onChange={e => { if (e.target.value) { addTagToTicket(parseInt(e.target.value)); e.target.value = ''; } }}
                  className="w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2.5 py-1.5
                             text-xs focus:outline-hidden focus:border-primary/50 transition-all">
                  <option value="">+ Ajouter un tag...</option>
                  {allTags.filter(t => !ticketTags.find(tt => tt.id === t.id)).map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              )}
            </PropRow>
            {/* CHAMPS PERSONNALISÉS */}
            {ticket.fields?.length > 0 && (
              <div className={panelCard}>
                <SectionTitle>Informations</SectionTitle>
                <div className="space-y-2">
                  {ticket.fields.map(f => (
                    <label key={f.id} className="block">
                      <span className="text-[10px] text-ink-4">{f.label}</span>
                      {can('reply_ticket') && f.editable !== false ? (
                        <input value={fieldEdits[f.id] ?? f.value ?? ''} onChange={e => setFieldEdits(v => ({ ...v, [f.id]: e.target.value }))}
                          inputMode={f.type === 'number' ? 'decimal' : undefined} maxLength={200}
                          className="w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary/50" />
                      ) : (
                        <p className="text-xs text-ink-2">{f.value || '—'}</p>
                      )}
                    </label>
                  ))}
                  {Object.keys(fieldEdits).length > 0 && (
                    <button onClick={saveFields} className="w-full py-1.5 text-xs rounded-lg font-semibold bg-primary/10 text-primary-light border border-primary/20 hover:bg-primary/20">
                      Enregistrer
                    </button>
                  )}
                </div>
              </div>
            )}
            {/* COMPÉTENCES DEMANDÉES (v7): read by the automatic assignment of the teams */}
            {(ticket.skills?.length > 0 || (can('reply_ticket') && allSkills.length > 0)) && (
              <div className={panelCard}>
                <SectionTitle>Compétences demandées</SectionTitle>
                <div className="flex flex-wrap gap-1">
                  {(ticket.skills || []).map(s => (
                    <span key={s.id} className="inline-flex items-center gap-1 rounded-md bg-overlay/5 px-1.5 py-0.5 text-[11px] text-ink-2" title={s.from === 'subject' ? 'Demandée par le sujet' : undefined}>
                      {s.name}{s.from === 'subject' ? <span className="text-ink-4">{' · sujet'}</span> : can('reply_ticket') && (
                        <button onClick={() => saveSkills((ticket.skills || []).filter(x => x.from === 'ticket' && x.id !== s.id).map(x => x.id))} aria-label={`Retirer la compétence « ${s.name} »`} className="text-ink-4 hover:text-red-400"><X size={10} /></button>
                      )}
                    </span>
                  ))}
                </div>
                {can('reply_ticket') && allSkills.some(k => !(ticket.skills || []).some(s => s.id === k.id)) && (
                  <select value="" onChange={e => e.target.value && saveSkills([...(ticket.skills || []).filter(x => x.from === 'ticket').map(x => x.id), Number(e.target.value)])} aria-label="Demander une compétence"
                    className="mt-2 w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2 py-1.5 text-xs">
                    <option value="">Demander une compétence…</option>
                    {allSkills.filter(k => !(ticket.skills || []).some(s => s.id === k.id)).map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
                  </select>
                )}
              </div>
            )}
            {/* VISIBILITÉ */}
            {(grades.length > 0 || user?.role === 'fondateur') && can('manage_grades') && (
              <PropRow label="Visibilité">
                <select value={ticket.visibility_grade_id || ''} onChange={e => changeVisibility(e.target.value || null)} aria-label="Visibilité du ticket"
                  disabled={savingVisibility}
                  className="w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2.5 py-2
                             text-xs focus:outline-hidden focus:border-primary/50 transition-all disabled:opacity-50">
                  <option value="">Tous les membres du staff</option>
                  {grades.map(g => (
                    <option key={g.id} value={g.id}>{g.name} et supérieurs</option>
                  ))}
                  {user?.role === 'fondateur' && <option value="-1">🔒 Confidentiel (fondateurs uniquement)</option>}
                </select>
                {ticket.visibility_grade_id > 0 && (
                  <p className="text-[10px] text-amber-400 mt-2">
                    Ticket restreint — visible uniquement par certains grades, sur le dashboard comme sur Discord.
                  </p>
                )}
              </PropRow>
            )}
          </SideGroup>

          <SideGroup id="aide" icon={Lightbulb} title="Aide" open={!closedGroups.includes('aide')} onToggle={() => toggleGroup('aide')}>
            {/* v12 (ROADMAP 5.1): summary by the AI, when the space allows it */}
            {ai && can('reply_ticket') && ticket.visibility_grade_id !== -1 && !ticket.anonymized_at && (
              <AiSummary ai={ai} ticketId={ticket.id} panelCard={panelCard} onNote={ticket.status === 'open' ? text => { setComposeMode('note'); setNewNote(n => (n?.trim() ? `${n}\n\n${text}` : text)); setTimeout(() => replyRef.current?.focus(), 30); } : null} />
            )}
            {/* v11: suggested articles */}
            {ticket.status === 'open' && <KbSuggestions ticketId={ticket.id} panelClass={panelCard} onInsert={url => setReplyText(t => (t ? `${t}\n` : '') + url)} />}
            {/* TICKETS SIMILAIRES */}
            {similar?.tickets?.length > 0 && (
              <div className={panelCard}>
                <SectionTitle>Tickets similaires</SectionTitle>
                <ul className="space-y-3">
                  {similar.tickets.map(s => (
                    <li key={s.id} className="rounded-lg border border-overlay/6 bg-overlay/2 p-2.5 space-y-1.5">
                      <button onClick={() => navigate(`/tickets/${s.id}`)} className="text-left w-full">
                        <p className="text-xs font-medium text-ink-1 truncate"><span className="font-mono text-ink-4">#{s.id}</span> {s.subject || '—'}</p>
                        <p className="text-[10px] text-ink-4">
                          Résolu {s.closed_at ? `le ${fmtDate(s.closed_at, { dateStyle: 'short' })}` : ''}{s.closed_by_tag ? ` par ${s.closed_by_tag}` : ''}
                          {s.rating ? ` · ${'★'.repeat(s.rating)}` : ''}
                        </p>
                      </button>
                      {s.reply && (
                        <>
                          <p className="text-[11px] text-ink-2 line-clamp-3 whitespace-pre-wrap border-l-2 border-primary/40 pl-2">{s.reply.content}</p>
                          {ticket.status === 'open' && can('reply_ticket') && (
                            <button onClick={() => reuseReply(s.reply.content)}
                              className="text-[11px] font-medium text-primary-light hover:underline">Reprendre cette réponse</button>
                          )}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ExtensionPanels ticket={ticket} panelCard={panelCard} onInsert={can('reply_ticket') ? insertFromExtension : null} />
            {/* v12 (ROADMAP 3.1): a knowledge base article from a resolved or closed ticket (a draft for the staff) */}
            {(ticket.status === 'closed' || ticket.resolved_at) && ticket.visibility_grade_id !== -1 && can('manage_settings') && (
              <div className={panelCard}>
                <SectionTitle>Base de connaissances</SectionTitle>
                <p className="text-[11px] text-ink-3 mb-2">Un brouillon visible du staff seulement, avec le sujet et la résolution (ou les dernières réponses). Relis-le et retire ce qui est personnel avant de le publier.</p>
                <button type="button" onClick={async () => {
                  try { const { data } = await api.post('/faq/from-ticket', { ticketId: ticket.id }); toast.success('Brouillon d\'article créé'); navigate(`/faq?edit=${data.id}`); }
                  catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
                }} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:text-ink-1 hover:bg-overlay/5">Créer un article depuis ce ticket</button>
              </div>
            )}
          </SideGroup>

          <SideGroup id="actions" icon={Ellipsis} title="Plus d'actions" open={!closedGroups.includes('actions')} onToggle={() => toggleGroup('actions')}>
            {/* RAPPELS */}
            <div className={panelCard}>
              <SectionTitle>Me le rappeler</SectionTitle>
              <input value={reminderNote} onChange={e => setReminderNote(e.target.value)} maxLength={200} placeholder="Note (optionnel)"
                aria-label="Note du rappel"
                className="w-full bg-surface border border-overlay/[0.07] text-ink-1 placeholder-ink-4 rounded-xl px-2.5 py-2 text-xs focus:outline-hidden focus:border-primary/50 mb-2" />
              <div className="grid grid-cols-3 gap-1.5">
                {[['1h', 'Dans 1 h'], ['4h', 'Dans 4 h'], ['1d', 'Demain'], ['2d', 'Dans 2 j'], ['1w', 'Dans 1 sem.']].map(([v, label]) => (
                  <button key={v} onClick={() => addReminder(v)}
                    className="py-1.5 rounded-lg text-[11px] text-ink-3 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">{label}</button>
                ))}
              </div>
              {reminders.filter(r => !r.sent_at).length > 0 && (
                <ul className="mt-2.5 space-y-1">
                  {reminders.filter(r => !r.sent_at).map(r => (
                    <li key={r.id} className="flex items-center gap-1.5 text-[11px] text-ink-2">
                      <AlarmClock size={11} className="text-primary-light shrink-0" />
                      <span className="flex-1 truncate">{fmtDate(r.remind_at, { dateStyle: 'short', timeStyle: 'short' })}{r.note ? ` · ${r.note}` : ''}</span>
                      <button onClick={() => removeReminder(r.id)} aria-label="Supprimer le rappel" className="text-ink-4 hover:text-red-400"><X size={11} /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {ticket.status === 'open' && can('close_ticket') && can('reply_ticket') && (
              <div className={panelCard}>
                <SectionTitle>Fusionner</SectionTitle>
                {mergeCandidates === null ? (
                  <button onClick={loadMergeCandidates}
                    className="w-full flex items-center justify-center gap-1.5 py-2 text-xs rounded-xl border border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:bg-overlay/4">
                    <GitMerge size={12} /> Fusionner avec un autre ticket du membre
                  </button>
                ) : mergeCandidates.length === 0 ? (
                  <p className="text-[11px] text-ink-4">Ce membre n'a pas d'autre ticket ouvert.</p>
                ) : (
                  <div className="space-y-2">
                    <select value={mergeTarget} onChange={e => setMergeTarget(e.target.value)} aria-label="Ticket cible"
                      className="w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2.5 py-2 text-xs focus:outline-hidden focus:border-primary/50">
                      {mergeCandidates.map(c => (
                        <option key={c.id} value={c.id}>#{c.id} — {c.subject || 'Sans sujet'}</option>
                      ))}
                    </select>
                    <button onClick={mergeInto} disabled={merging || !mergeTarget}
                      className="w-full flex items-center justify-center gap-1.5 py-2 text-xs rounded-xl font-semibold border bg-primary/10 text-primary-light border-primary/20 hover:bg-primary/20 disabled:opacity-50">
                      <GitMerge size={12} /> {merging ? 'Fusion…' : 'Fusionner ce ticket dans la cible'}
                    </button>
                  </div>
                )}
              </div>
            )}
            {ticket.status === 'open' && ticket.visibility_grade_id !== -1 && can('close_ticket') && can('reply_ticket') && (
              <div className={panelCard}>
                <SectionTitle>Découper</SectionTitle>
                <button onClick={() => setSplitOpen(true)}
                  className="w-full flex items-center justify-center gap-1.5 py-2 text-xs rounded-xl border border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:bg-overlay/4">
                  <Scissors size={12} /> Faire un nouveau ticket de certains messages
                </button>
                {splitOpen && <SplitTicketModal ticket={ticket} notes={notes} onClose={() => setSplitOpen(false)}
                  onDone={newId => { setSplitOpen(false); navigate(`/tickets/${newId}`); }} />}
              </div>
            )}
            {/* SECRETS (v12) */}
            {can('reply_ticket') && <div className={panelCard}><TicketSecrets ticketId={ticket.id} onInsert={ticket.status === 'open' ? insertFromExtension : null} /></div>}
            {/* SIGNATURE (v8) */}
            {can('reply_ticket') && <div className={panelCard}><SignaturesPanel type="ticket" id={ticket.id} compact /></div>}
            {/* SPAM (v12) */}
            {can('close_ticket') && (ticket.spam_at || ticket.status === 'open') && (
              <div className={panelCard}>
                <SectionTitle>Spam</SectionTitle>
                {ticket.spam_at ? (
                  <div className="flex items-center gap-2 text-xs text-ink-2">
                    <span className="flex-1">{`Marqué comme spam le ${fmtDate(ticket.spam_at, { dateStyle: 'medium', timeStyle: 'short' })}`}</span>
                    <button onClick={unmarkSpam} className="px-2.5 py-1 rounded-lg text-[11px] text-ink-3 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">Pas un spam</button>
                  </div>
                ) : (
                  <>
                    <p className="text-[11px] text-ink-4 mb-2">Fermé sans message ni enquête au demandeur, hors des statistiques de clôture.</p>
                    {user?.role === 'fondateur' && (
                      <label className="flex items-center gap-2 text-xs text-ink-2 mb-2">
                        <input type="checkbox" checked={spamBlock} onChange={e => setSpamBlock(e.target.checked)} className="accent-primary" />
                        Bloquer aussi le demandeur (blacklist)
                      </label>
                    )}
                    <button onClick={markSpam} className="w-full py-1.5 rounded-lg text-xs text-red-300 border border-red-400/30 hover:bg-red-500/10">Marquer comme spam</button>
                  </>
                )}
              </div>
            )}
            {/* CORBEILLE (v12) */}
            {can('close_ticket') && ticket.status === 'closed' && (
              <div className={panelCard}>
                <SectionTitle>Corbeille</SectionTitle>
                <p className="text-[11px] text-ink-4 mb-2">Masqué partout, restaurable 30 jours depuis la liste des tickets, puis anonymisé.</p>
                <button onClick={moveToTrash} className="w-full py-1.5 rounded-lg text-xs text-ink-2 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">Mettre à la corbeille</button>
              </div>
            )}
            {/* TRANSCRIPT */}
            {ticket.transcript && can('view_transcripts') && (
              <div className={panelCard}>
                <SectionTitle>Transcript</SectionTitle>
                <p className="text-[10px] text-ink-4 mb-3">
                  {ticket.transcript.message_count} messages · {ticket.transcript.created_by_tag}
                </p>
                <div className="flex flex-col gap-1.5">
                  <a href={`/api/transcripts/${ticket.transcript.id}/html`} target="_blank" rel="noreferrer"
                    className="flex items-center gap-2 py-2 px-3 text-xs rounded-xl bg-primary/10 text-primary-light
                               border border-primary/20 hover:bg-primary/20 transition-colors font-semibold">
                    <FileText size={12} /> Voir HTML
                  </a>
                  <a href={`/api/transcripts/${ticket.transcript.id}/txt`}
                    className="flex items-center gap-2 py-2 px-3 text-xs rounded-xl bg-surface text-ink-2
                               border border-overlay/[0.07] hover:bg-surface-hover hover:border-overlay/12
                               transition-colors font-semibold">
                    Télécharger .txt
                  </a>
                </div>
              </div>
            )}
          </SideGroup>

        </div>
      </div>
      {secretAsk && <SecretChoice types={secretAsk.types} internal={secretAsk.internal} onChoice={secretAsk.resolve} />}
    </div>
  );
}
