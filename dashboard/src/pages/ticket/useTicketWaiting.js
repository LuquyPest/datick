import { useEffect, useState } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../../utils/format';

// Coming back to a ticket later: reminders, waiting until a date, scheduled follow-up
export default function useTicketWaiting({ id, loadTicket, withSecrets }) {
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

  return {
    reminders, reminderNote, setReminderNote, addReminder, removeReminder, snoozeAt, setSnoozeAt, snoozeUntil, snoozePreset, wakeNow, followupText,
    setFollowupText, sendingFollowup, sendFollowup,
  };
}
