import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, RotateCcw, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate } from '../utils/format';
import { confirmToast } from '../utils/confirmToast';

// v12: the trash of the closed tickets (fiche ticket → « Mettre à la corbeille »). Restorable for
// `days` days, then anonymised by the server; a founder can empty a ticket at once.
export default function TicketTrash({ isFounder, onChange }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ days: 30, items: [] });
  const load = useCallback(() => {
    api.get('/tickets/trash')
      .then(r => setData({ days: r.data?.days || 30, items: Array.isArray(r.data?.items) ? r.data.items : [] }))
      .catch(() => setData(d => ({ ...d, items: [] })));
  }, []);
  useEffect(() => { if (open) load(); }, [open, load]);

  const restore = async t => {
    try { await api.post(`/tickets/${t.id}/restore`); toast.success(`Ticket #${t.id} restauré`); load(); onChange?.(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const purge = async t => {
    if (!await confirmToast(`Supprimer définitivement le ticket #${t.id} ? Son contenu et son demandeur sont anonymisés, sans retour possible.`)) return;
    try { await api.delete(`/tickets/${t.id}/trash`); toast.success(`Ticket #${t.id} supprimé définitivement`); load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface border border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:border-overlay/12 text-xs font-medium transition-all duration-150">
        <Trash2 size={13} aria-hidden="true" /> Corbeille
      </button>
      {open && (
        <div role="dialog" aria-label="Corbeille" className="fixed inset-x-0 top-20 mx-auto z-40 w-[min(40rem,92vw)] rounded-2xl bg-surface border border-overlay/[0.07] shadow-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-ink-1">Corbeille</h2>
            <button type="button" onClick={() => setOpen(false)} aria-label="Fermer" className="p-1 rounded-lg text-ink-4 hover:text-ink-1 hover:bg-overlay/4"><X size={14} /></button>
          </div>
          <p className="text-[11px] text-ink-4 mb-3">{`Les tickets restent ici ${data.days} jours, puis sont anonymisés.`}</p>
          {!data.items.length ? (
            <p className="text-xs text-ink-3 py-6 text-center">La corbeille est vide.</p>
          ) : (
            <ul className="divide-y divide-overlay/[0.05] max-h-[60vh] overflow-y-auto">
              {data.items.map(t => (
                <li key={t.id} className="flex items-center gap-3 py-2 text-xs">
                  <span className="tabular-nums text-ink-3 shrink-0">{`#${t.id}`}</span>
                  <div className="flex-1 min-w-0">
                    <div className="truncate text-ink-1" translate="no">{t.subject || t.owner_tag}</div>
                    <div className="text-[11px] text-ink-4 flex flex-wrap gap-x-1.5">
                      <span>{`Mis à la corbeille le ${fmtDate(t.deleted_at, { dateStyle: 'medium' })}`}</span>
                      {t.deleted_by && <span translate="no">{`(${t.deleted_by})`}</span>}
                      <span aria-hidden="true">·</span>
                      <span>{`Anonymisé le ${fmtDate(t.purge_at, { dateStyle: 'medium' })}`}</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => restore(t)} className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] text-ink-2 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">
                    <RotateCcw size={11} aria-hidden="true" /> Restaurer
                  </button>
                  {isFounder && (
                    <button type="button" onClick={() => purge(t)} className="px-2.5 py-1 rounded-lg text-[11px] text-red-300 border border-red-400/30 hover:bg-red-500/10">Supprimer définitivement</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
