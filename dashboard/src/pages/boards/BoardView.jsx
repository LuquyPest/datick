import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Copy, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { ask } from '../../utils/ask';
import { fmtTime } from '../../utils/format';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { INPUT } from '../../components/ObjectPicker';
import BlockGrid from '../../components/boards/BlockGrid';
import { issuesOf } from '../../components/boards/blocks';
import { Header, Missing, Shared } from '../../components/boards/parts';
import useBlocks from '../../components/boards/useBlocks';
import { Cards } from './BoardTemplates';

// One board, read. Without a number in the address: the last one opened here, else the first of mine
const REFRESH = 60000;
// Kept on this device: two screens can each keep their board
const LAST = 'lastBoard';
const lastOne = () => { try { return Number(localStorage.getItem(LAST)); } catch { return 0; } };
export default function BoardView({ ctx, boards, setBoards }) {
  const { boardId } = useParams(), navigate = useNavigate();
  const [last] = useState(lastOne);
  const board = boardId ? boards.find(b => String(b.id) === boardId) : boards.find(b => b.id === last) || boards[0];
  const { data, at, failed, busy, refresh } = useBlocks(board?.widgets || [], REFRESH);
  useEffect(() => { try { if (boardId && board) localStorage.setItem(LAST, String(board.id)); } catch { /* storage unavailable */ } }, [boardId, board]);
  if (boardId && !board) return <Missing to="/tableaux" back="Revenir aux tableaux">Ce tableau n'existe plus, ou n'est plus partagé avec toi.</Missing>;
  const remove = async () => {
    if (!await ask(`Supprimer le tableau de bord « ${board.name} » ?`)) return;
    try { const r = await api.delete(`/dashboards/${board.id}`); setBoards(r.data.boards || []); toast.success('Tableau supprimé'); navigate('/tableaux', { replace: true }); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const mine = boards.filter(b => b.mine), others = boards.filter(b => !b.mine), issues = board?.mine ? issuesOf(board) : [];
  const option = b => <option key={b.id} value={b.id} translate="no">{b.name}</option>;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header>
        {boards.length > 1 && <select value={board.id} onChange={e => navigate(`/tableaux/${e.target.value}`)} aria-label="Tableau de bord" className={`${INPUT} w-auto! max-w-full`}>
          {mine.length > 0 && <optgroup label="Les miens">{mine.map(option)}</optgroup>}{others.length > 0 && <optgroup label="Partagés avec moi">{others.map(option)}</optgroup>}
        </select>}
        <Link to="/tableaux/modeles" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau tableau</Link>
      </Header>
      {!board ? (
        <section className="space-y-3">
          <p className="text-sm text-ink-2">Aucun tableau pour le moment. Pars d'un de ceux-ci : tu verras tes chiffres avant d'enregistrer.</p>
          <Cards ctx={ctx} />
        </section>
      ) : (<>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="text-base font-semibold text-ink-1 wrap-anywhere" translate="no">{board.name}</h2>
            {board.description && <p className="text-xs text-ink-2 wrap-anywhere" translate="no">{board.description}</p>}
            <Shared b={board} ctx={ctx} />
          </div>
          <p role="status" className="text-xs text-ink-3 py-2">{failed ? <span className="text-red-400">Les chiffres ne se mettent plus à jour.</span> : at ? `Chiffres de ${fmtTime(at)}` : ''}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={refresh} disabled={busy} className={SECONDARY}><RefreshCw size={12} className={busy ? 'animate-spin' : ''} aria-hidden="true" />Actualiser</button>
            {board.mine ? <Link to={`/tableaux/${board.id}/modifier`} className={SECONDARY}><Pencil size={12} aria-hidden="true" />Modifier</Link>
              : <Link to={`/tableaux/nouveau?copie=${board.id}`} className={SECONDARY}><Copy size={12} aria-hidden="true" />En faire le mien</Link>}
            {board.mine && <button type="button" onClick={remove} aria-label="Supprimer ce tableau de bord" className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} /></button>}
          </div>
        </div>
        {issues.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/6 px-4 py-3 text-xs text-ink-2">
            <AlertTriangle size={16} className="shrink-0 text-amber-400" aria-hidden="true" />
            <ul className="min-w-0 flex-1 basis-48">{issues.map(x => <li key={x}>{x}</li>)}</ul>
            <Link to={`/tableaux/${board.id}/modifier`} className={SECONDARY}>Corriger</Link>
          </div>
        )}
        {board.widgets.length ? <BlockGrid widgets={board.widgets} data={data} /> : <p className="rounded-2xl border border-dashed border-overlay/12 px-6 py-10 text-center text-sm text-ink-3">Ce tableau n'a pas encore de bloc.</p>}
        {!board.mine && <p className="text-xs text-ink-3">Tes chiffres : seuls les tickets que tu as le droit de voir sont comptés.</p>}
      </>)}
    </div>
  );
}
