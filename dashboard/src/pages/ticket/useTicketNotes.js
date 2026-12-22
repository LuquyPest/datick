import { useEffect, useState } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../../utils/confirmToast';

// Actions on a message: files and who may open them, pin, edit, delete
export default function useTicketNotes({ id, user, can, ticket, notes, setNotes }) {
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

  const canDeleteNote = (note) => user?.role === 'fondateur' || note.author_id === user?.id;

  return {
    emailFiles, fileAccess, setFileAccess, saveFileAccess, togglePin, pinnedNotes, deleteNote, editingNote, setEditingNote, savingEdit, saveNoteEdit,
    canEditNote, canDeleteNote,
  };
}
