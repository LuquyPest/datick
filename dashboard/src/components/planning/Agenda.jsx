import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Copy } from 'lucide-react';
import api from '../../api';
import { PRIMARY, SECONDARY } from '../RecordPage';
import { Dialog, fail } from './shared';

// The iCal link of my own planning (v5.4), opened from the top of the page since v22.3
export default function Agenda({ onClose }) {
  const [ical, setIcal] = useState(null);
  const make = async () => { try { setIcal((await api.post('/planning/ical')).data.url); } catch (err) { fail(err); } };
  const drop = async () => { try { await api.delete('/planning/ical'); setIcal(null); toast.success('Lien iCal retiré'); } catch (err) { fail(err); } };
  return (
    <Dialog title="Dans mon agenda (iCal)" onClose={onClose}>
      <p className="text-xs text-ink-3">Un lien secret à ajouter à Google Agenda, Outlook ou Calendrier : mes tâches planifiées, les échéances de mes tickets, mes créneaux et mes absences. En créer un nouveau coupe l'ancien.</p>
      {ical && (
        <div className="flex items-center gap-2"><code className="flex-1 break-all rounded bg-overlay/6 px-1.5 py-1 text-[11px] text-ink-2">{ical}</code>
          <button type="button" onClick={() => navigator.clipboard?.writeText(ical).then(() => toast.success('Copié'))} aria-label="Copier le lien iCal" className="p-1.5 text-ink-3 hover:text-ink-1"><Copy size={12} /></button></div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={make} className={PRIMARY}>{ical ? 'Nouveau lien' : 'Créer mon lien iCal'}</button>
        <button type="button" onClick={drop} className={SECONDARY}>Retirer mon lien</button>
      </div>
    </Dialog>
  );
}
