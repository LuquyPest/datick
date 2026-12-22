import { useState } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../../utils/confirmToast';

// Following, pinning, spam, trash and voice channel of the ticket
export default function useTicketMore({ id, goBack, ticket, setTicket, loadTicket }) {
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

  return { toggleFollow, toggleTicketPin, spamBlock, setSpamBlock, markSpam, unmarkSpam, moveToTrash, voiceBusy, openVoice, closeVoice, joinVoice };
}
