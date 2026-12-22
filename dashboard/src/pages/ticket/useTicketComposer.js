import { useEffect, useLayoutEffect, useState, useRef } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import useDraft, { dropDraft } from '../../hooks/useDraft';
import { confirmToast } from '../../utils/confirmToast';
import { STAFF_REPLY_SOURCES } from './parts';

// The reply box: reply or internal note, file, preview, delay before sending, secrets, mentions, telling the others that I write
export default function useTicketComposer({ pane, teamList, id, user, displayPrefs, notes, setNotes, draftKey, staff, grades, ticketId, loadTicket, typers }) {
  const [newNote, setNewNote, noteRestored] = useDraft(draftKey && `${draftKey}:note`, { ticketId: id, kind: 'note' });
  const [savingNote, setSavingNote] = useState(false);
  const [replyText, setReplyText, replyRestored] = useDraft(draftKey && `${draftKey}:reply`, { ticketId: id, kind: 'reply' });
  const [sendingReply, setSendingReply] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [composeMode, setComposeMode] = useState('reply');
  // v12.1: in a window side by side, the reply box opens on demand (two buttons) to leave room to the conversation
  // v12.2: on a phone the reply box starts folded (a « Répondre » bar), so that the conversation has the room
  const [composerOpen, setComposerOpen] = useState(() => !pane && !(typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches));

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
  const replyRef = useRef(null);
  // v12.2: the reply box grows with its text (up to 18 lines), then scrolls
  useLayoutEffect(() => {
    const el = replyRef.current;
    if (!el?.style) return; // the visual editor grows by itself
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 360)}px`;
  }, [replyText, newNote, composeMode, composerOpen]);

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

  const composeText    = composeMode === 'note' ? newNote    : replyText;
  const setComposeText = composeMode === 'note' ? setNewNote : setReplyText;
  const composeSending = composeMode === 'note' ? savingNote : sendingReply;
  const handleSend     = composeMode === 'note' ? addNote    : sendReply;

  return {
    setNewNote, noteRestored, setReplyText, replyRestored, anonymous, setAnonymous, composeMode, setComposeMode, composerOpen, setComposerOpen,
    replyRef, secretAsk, withSecrets, mentionQuery, mentionMatches, insertMention, replyFile, setReplyFile, macroTpl, setMacroTpl, fileInputRef,
    acceptFile, pickFile, pasteFile, dragOver, setDragOver, dropFile, preview, setPreview, heldFor, held, visual, sendReply, composeText,
    setComposeText, composeSending, handleSend,
  };
}
