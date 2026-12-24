import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Filter, Loader2, Plus, Settings2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { translateText } from '../../i18n';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import EditorPage from '../../components/EditorPage';
import { moved } from '../../components/SortableList';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import BlockGrid from '../../components/boards/BlockGrid';
import BlockPanel, { Pick, orgOptions, teamOptions } from '../../components/boards/BlockPanel';
import useBlocks from '../../components/boards/useBlocks';
import { ABOUT, ICONS, KINDS, METRICS, PERIODS, bare, keyed, ownTitle, withWhat } from '../../components/boards/blocks';
import { templateOf } from '../../components/boards/templates';
import { BAND, Loading, Missing, SharePanel, Versions } from '../../components/boards/parts';

// A board being written (v21.4): the board itself, with the real figures, and on the right one thing
// opened at a time — its name and who sees it, what is common to every block, one block, or a new one
const bodyOf = b => ({ name: b.name, description: b.description || '', sharing: b.sharing, teamId: b.teamId, widgets: b.widgets.map(bare) });
const startOf = b => ({ name: b.name, description: b.description || '', sharing: b.sharing, teamId: b.teamId, widgets: b.widgets.map(keyed) });
const EMPTY = { name: '', description: '', sharing: 'private', teamId: null, widgets: [] };
const MAX = 24;

export default function BoardEditor(props) {
  const { ctx, boards } = props, { boardId } = useParams(), [params] = useSearchParams();
  const source = boards.find(b => String(b.id) === (boardId || params.get('copie')));
  if (!ctx.ready) return <Loading />;
  if (boardId && !source?.mine) return <Missing to="/tableaux" back="Revenir aux tableaux">{source ? 'Seul son auteur modifie ce tableau.' : 'Ce tableau n\'existe plus.'}</Missing>;
  const template = boardId || source ? null : templateOf(params.get('modele'));
  const start = () => {
    if (boardId) return startOf(source);
    if (source) return { ...startOf(source), name: source.name, sharing: 'private', teamId: null };
    if (!template) return EMPTY;
    const about = template.ask === 'team' ? { team: (ctx.mine[0] || ctx.teams[0])?.id ?? null } : template.ask === 'organization' ? { organization: ctx.orgs[0]?.id ?? null } : {};
    return { ...EMPTY, name: translateText(template.title), widgets: template.blocks(translateText).map(w => keyed({ ...w, filters: { ...w.filters, ...about } })) };
  };
  return <Form key={boardId || params.toString()} {...props} saved={boardId ? source : null} start={start} ask={template?.ask} />;
}

function Common({ board, ctx, onChange }) {
  const all = k => { const v = [...new Set(board.widgets.map(w => w.filters?.[k] ?? null))]; return v.length === 1 ? v[0] : null; };
  const set = (k, v) => onChange({ ...board, widgets: board.widgets.map(w => ({ ...w, filters: { ...w.filters, [k]: v } })) });
  const mixed = ['team', 'organization', 'days'].some(k => new Set(board.widgets.map(w => w.filters?.[k] ?? null)).size > 1);
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-3">Un choix fait ici remplace celui de chaque bloc.</p>
      <Pick label="Équipe" value={all('team')} onChange={v => set('team', v && Number(v))} any="Toutes équipes" gone="Équipe supprimée" options={teamOptions(ctx)} />
      <Pick label="Organisation" value={all('organization')} onChange={v => set('organization', v && Number(v))} any="Toutes organisations" gone="Organisation supprimée" options={orgOptions(ctx)} />
      <label className="block"><span className="block text-xs text-ink-3 mb-1">Période</span><select value={all('days') || ''} onChange={e => e.target.value && set('days', Number(e.target.value))} className={INPUT}>
        {!all('days') && <option value="">Selon le bloc</option>}{PERIODS.map(n => <option key={n} value={n}>{`${n} derniers jours`}</option>)}</select></label>
      {mixed && <p className="text-xs text-ink-3">Les blocs n'ont pas tous le même réglage aujourd'hui.</p>}
    </div>
  );
}

function Add({ onAdd, full }) {
  const Item = ({ what }) => { const w = withWhat({}, what), Icon = ICONS[w.kind]; return (
    <li><button type="button" disabled={full} onClick={() => onAdd(w)} className="flex w-full items-start gap-2.5 rounded-xl border border-overlay/8 px-3 py-2 text-left hover:border-primary/40 disabled:opacity-50">
      <Icon size={15} className="mt-0.5 shrink-0 text-primary-light" aria-hidden="true" /><span className="min-w-0"><span className="block text-xs font-medium text-ink-1">{ownTitle(w)}</span><span className="block text-xs text-ink-3">{ABOUT[what]}</span></span></button></li>); };
  return <>
    {full && <p className="text-xs text-ink-3">{`Un tableau a ${MAX} blocs au plus.`}</p>}
    <ul className="space-y-1.5">{[...Object.keys(METRICS), ...Object.keys(KINDS).filter(k => k !== 'count')].map(k => <Item key={k} what={k} />)}</ul>
  </>;
}

function Form({ ctx, setBoards, saved, start, ask }) {
  const navigate = useNavigate();
  const [board, setBoard] = useState(start), [clean, setClean] = useState(() => (saved ? JSON.stringify(bodyOf(board)) : ''));
  const [open, setOpen] = useState(() => (ask ? 'common' : board.widgets.length ? 'board' : 'add')), [busy, setBusy] = useState(false);
  const { data } = useBlocks(board.widgets);
  const panel = useRef(null), heading = useRef(null), [asked, setAsked] = useState(0);
  const dirty = JSON.stringify(bodyOf(board)) !== clean && (!!saved || board.widgets.length > 0 || !!board.name);
  useLeaveGuard(dirty && !busy);
  const show = id => { setOpen(id); setAsked(n => n + 1); };
  // Under the board on a phone: the panel comes to the person who opened it
  useEffect(() => { if (!asked) return; if (window.innerWidth < 1024) panel.current?.scrollIntoView({ block: 'start' }); heading.current?.focus({ preventScroll: true }); }, [asked]);

  const at = board.widgets.findIndex(w => w._k === open), block = board.widgets[at];
  const part = block ? 'block' : ['add', 'common'].includes(open) ? open : 'board';
  const change = w => setBoard(b => ({ ...b, widgets: b.widgets.map(x => (x._k === w._k ? w : x)) }));
  const add = w => { const made = keyed({ ...w, filters: { days: 30 } }); setBoard(b => ({ ...b, widgets: [...b.widgets, made] })); show(made._k); };
  const removeAt = i => { setBoard(b => ({ ...b, widgets: b.widgets.filter((_, j) => j !== i) })); if (board.widgets[i]._k === open || board.widgets.length === 1) setOpen(board.widgets.length === 1 ? 'add' : 'board'); setAsked(n => n + 1); };
  const missing = !board.name.trim() ? 'Donne un nom au tableau pour l\'enregistrer.' : board.sharing === 'team' && !board.teamId ? 'Choisis l\'équipe avec qui partager.' : '';
  const save = async () => {
    setBusy(true);
    try {
      const r = saved ? await api.put(`/dashboards/${saved.id}`, bodyOf(board)) : await api.post('/dashboards', bodyOf(board));
      setBoards(r.data.boards || []); setClean(JSON.stringify(bodyOf(board))); toast.success('Tableau de bord enregistré'); navigate(`/tableaux/${saved?.id || r.data.id}`, { replace: !saved });
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const TITLES = { board: 'Nom et partage', common: 'Pour tous les blocs', add: 'Ajouter un bloc', block: 'Le bloc' };
  const tool = (id, Icon, label) => <button type="button" aria-pressed={part === id} onClick={() => show(id)} className={`${SECONDARY} ${part === id ? 'border-primary/50! bg-primary/10 text-ink-1!' : ''}`}><Icon size={12} aria-hidden="true" />{label}</button>;
  return (
    <EditorPage list="/tableaux" listLabel="Tableaux" title={board.name || 'Nouveau tableau'} dirty={dirty} previewLabel="Réglages" scroll
      actions={<button type="button" onClick={save} disabled={busy || !!missing || (!!saved && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer le tableau</button>}
      preview={
        <section ref={panel} aria-labelledby="partie" className={`${BAND} space-y-3 scroll-mt-40 lg:scroll-mt-20`}>
          <h3 id="partie" ref={heading} tabIndex={-1} className="outline-hidden text-sm font-semibold text-ink-1">{TITLES[part]}</h3>
          {part === 'block' && <BlockPanel key={open} w={block} ctx={ctx} onChange={change} />}
          {part === 'add' && <Add onAdd={add} full={board.widgets.length >= MAX} />}
          {part === 'common' && <Common board={board} ctx={ctx} onChange={setBoard} />}
          {part === 'board' && <>
            <label className="block"><span className="block text-xs text-ink-3 mb-1">Nom du tableau</span><input value={board.name} onChange={e => setBoard({ ...board, name: e.target.value })} maxLength={60} placeholder="Suivi de l'équipe" className={INPUT} /></label>
            <label className="block"><span className="block text-xs text-ink-3 mb-1">À quoi il sert (facultatif)</span><input value={board.description} onChange={e => setBoard({ ...board, description: e.target.value })} maxLength={200} className={INPUT} /></label>
            <SharePanel value={board} was={saved?.sharing} ctx={ctx} onChange={v => setBoard({ ...board, ...v })} what="Chacun y voit ses propres chiffres : un ticket que quelqu'un n'a pas le droit de voir n'y est ni compté ni listé pour lui." />
            {saved && <details className="text-xs"><summary className="cursor-pointer py-1 font-semibold text-ink-2">Versions précédentes</summary>
              <Versions url={`/dashboards/${saved.id}/versions`} saved={saved.updatedAt} say={v => `${v.widgets?.length || 0} bloc(s)`}
                onTake={v => { setBoard({ ...board, name: v.name, description: v.description || '', widgets: (v.widgets || []).map(keyed) }); toast.success('Version reprise ici, à enregistrer'); }} /></details>}
          </>}
        </section>}>
      <div className="flex flex-wrap items-center gap-1.5">
        {tool('add', Plus, 'Ajouter un bloc')}{tool('common', Filter, 'Pour tous les blocs')}{tool('board', Settings2, 'Nom et partage')}
      </div>
      {missing && <p className="text-xs text-ink-3">{missing}</p>}
      {board.widgets.length ? <BlockGrid widgets={board.widgets} data={data} edit={{ open, onOpen: show, onMove: (a, b) => setBoard(x => ({ ...x, widgets: moved(x.widgets, a, b) })), onRemove: removeAt }} />
        : <p className="rounded-2xl border border-dashed border-overlay/12 px-6 py-12 text-center text-sm text-ink-3">Choisis un premier bloc : il s'affiche ici avec tes vrais chiffres.</p>}
    </EditorPage>
  );
}
