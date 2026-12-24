import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ExternalLink, Loader2, Plus, Trash2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { ask } from '../../utils/ask';
import { translateText } from '../../i18n';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import EditorPage from '../../components/EditorPage';
import Folds from '../../components/Fold';
import SortableList, { moved } from '../../components/SortableList';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import BlockGrid from '../../components/boards/BlockGrid';
import useBlocks from '../../components/boards/useBlocks';
import WallView from '../../components/boards/WallView';
import { Pick, teamOptions } from '../../components/boards/BlockPanel';
import { SHARING } from '../../components/boards/blocks';
import { ALL, DEFAULTS, LEVELS, SIZES, labelOf } from '../../components/boards/wall';
import { Loading, Missing, SharePanel, Versions, teamName } from '../../components/boards/parts';

// A wall screen being set (v21.4): what it will show on the left, with the real figures, its settings on
// the right, one subject at a time
const MAX = 8;
let last = 0;
const key = v => ({ ...v, _k: `v${++last}` });
const bodyOf = s => ({ name: s.name, description: s.description || '', sharing: s.sharing, teamId: s.teamId, settings: { ...s.settings, views: s.settings.views.map(({ _k, ...v }) => v) } });
const open = s => ({ name: s.name, description: s.description || '', sharing: s.sharing, teamId: s.teamId, settings: { ...DEFAULTS, ...s.settings, views: (s.settings.views || []).map(key) } });
const view = (o = {}) => ({ name: '', team: null, blocks: ALL, ...o });
const START = {
  support: () => ({ name: 'Tout le support', settings: {} }),
  equipes: ctx => ({ name: 'Une équipe après l\'autre', settings: { views: ctx.teams.slice(0, MAX).map(t => view({ team: t.id, blocks: ALL.filter(b => b !== 'teams') })) } }),
  urgences: () => ({ name: 'Alertes seulement', settings: { views: [view({ blocks: ['breached', 'waiting', 'urgent', 'incidents'] })], size: 'large' } }),
  tableaux: (ctx, boards) => ({ name: 'Mes tableaux', settings: { views: boards.slice(0, MAX).map(b => ({ name: '', board: b.id })) } }),
};

export default function ScreenEditor(props) {
  const { ctx, screens, boards } = props, { screenId } = useParams(), [params] = useSearchParams();
  const isNew = screenId === 'nouveau', saved = isNew ? null : screens.find(s => String(s.id) === screenId);
  if (!ctx.ready) return <Loading />;
  if (!isNew && !saved?.mine) return <Missing to="/tableaux/ecrans" back="Revenir aux écrans">{saved ? 'Seul son auteur règle cet écran.' : 'Cet écran n\'existe plus.'}</Missing>;
  const start = () => {
    if (saved) return open(saved);
    const s = (START[params.get('modele')] || START.support)(ctx, boards);
    if (s.settings.views && !s.settings.views.length) delete s.settings.views;
    return open({ sharing: 'private', teamId: null, ...s, name: translateText(s.name), settings: { ...DEFAULTS, ...s.settings } });
  };
  return <Form key={screenId + (params.get('modele') || '')} {...props} saved={saved} start={start} />;
}

function Preview({ v, s, boards }) {
  const board = v.board ? boards.find(b => b.id === v.board) : null;
  const [got, setGot] = useState({}), team = v.team || '';
  const { data } = useBlocks(board?.widgets || []);
  useEffect(() => {
    if (v.board) return undefined;
    let live = true;
    api.get('/analytics/noc', team ? { params: { team } } : undefined).then(r => { if (live) setGot(g => ({ ...g, [team]: r.data })); }).catch(() => { if (live) setGot(g => ({ ...g, [team]: g[team] || false })); });
    return () => { live = false; };
  }, [team, v.board]);
  if (v.board) return board ? <BlockGrid widgets={board.widgets} data={data} still hideSubjects={s.hideSubjects} /> : <p className="text-sm text-ink-3">Ce tableau n'existe plus.</p>;
  const d = got[team];
  if (d === undefined) return <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (!d) return <p className="text-sm text-ink-3">Les chiffres ne répondent pas.</p>;
  return v.blocks.length ? <WallView data={d} blocks={v.blocks} levels={s.levels} hideSubjects={s.hideSubjects} flag /> : <p className="text-sm text-ink-3">Choisis au moins un bloc.</p>;
}

function ViewPanel({ v, ctx, boards, onChange }) {
  const toggle = id => onChange({ ...v, blocks: v.blocks.includes(id) ? v.blocks.filter(b => b !== id) : [...v.blocks, id] });
  const off = ALL.filter(id => !v.blocks?.includes(id));
  return (
    <div className="space-y-3">
      <Pick label="Ce que la vue montre" value={v.board || null} any="Les chiffres du moment" gone="Tableau supprimé" options={boards.map(b => [b.id, b.name, true])}
        onChange={id => onChange(id ? { _k: v._k, name: v.name, board: Number(id) } : { ...view({ name: v.name }), _k: v._k })} />
      <label className="block"><span className="block text-xs text-ink-3 mb-1">Titre de la vue (facultatif)</span><input value={v.name} onChange={e => onChange({ ...v, name: e.target.value })} maxLength={60} className={INPUT} /></label>
      {!v.board && <>
        <Pick label="Équipe" value={v.team} onChange={t => onChange({ ...v, team: t && Number(t) })} any="Toutes équipes" gone="Équipe supprimée" options={teamOptions(ctx)} />
        <div>
          <p className="text-xs font-semibold text-ink-2 mb-1.5">Blocs affichés, dans l'ordre</p>
          <SortableList items={v.blocks} keyOf={b => b} nameOf={b => translateText(labelOf(b))} label="Blocs affichés" onMove={(a, b) => onChange({ ...v, blocks: moved(v.blocks, a, b) })}>
            {b => <label className="flex items-center gap-2 py-1 text-xs text-ink-1"><input type="checkbox" checked onChange={() => toggle(b)} className="accent-primary" /><span className="wrap-anywhere">{labelOf(b)}</span></label>}
          </SortableList>
          {off.length > 0 && <ul aria-label="Blocs masqués" className="mt-2 space-y-1">{off.map(b => <li key={b}><label className="flex items-center gap-2 px-2 py-1 text-xs text-ink-3"><input type="checkbox" checked={false} onChange={() => toggle(b)} className="accent-primary" /><span className="wrap-anywhere">{labelOf(b)}</span></label></li>)}</ul>}
        </div>
      </>}
    </div>
  );
}

const number = v => { const n = parseInt(v, 10); return Number.isInteger(n) && n > 0 ? Math.min(n, 100000) : null; };
function Levels({ levels, onChange }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-3">À partir de ce nombre, le chiffre passe en orange, puis en rouge, avec un signe. Vide : jamais.</p>
      <table className="w-full text-xs">
        <thead><tr className="text-left text-ink-3"><th scope="col" className="pb-1 font-medium">Chiffre</th><th scope="col" className="pb-1 font-medium w-20">Orange</th><th scope="col" className="pb-1 font-medium w-20">Rouge</th></tr></thead>
        <tbody>{LEVELS.map(([id, label]) => { const l = levels[id] || {}; return (
          <tr key={id}><th scope="row" className="py-1 pr-2 text-left font-normal text-ink-1 wrap-anywhere">{label}</th>
            {[['warn', 'orange'], ['bad', 'rouge']].map(([k, word]) => <td key={k} className="py-1 pr-1"><input inputMode="numeric" value={l[k] ?? ''} aria-label={`${label} : seuil ${word}`} aria-invalid={!!(l.warn && l.bad && l.warn > l.bad) || undefined}
              onChange={e => onChange({ ...levels, [id]: { warn: null, bad: null, ...l, [k]: number(e.target.value) } })} className={INPUT} /></td>)}</tr>); })}</tbody>
      </table>
      {LEVELS.some(([id]) => levels[id]?.warn && levels[id]?.bad && levels[id].warn > levels[id].bad) && <p role="alert" className="text-xs text-red-400">Le seuil orange doit venir avant le rouge.</p>}
    </div>
  );
}

function Form({ ctx, boards, saved, setScreens, start }) {
  const navigate = useNavigate();
  const [screen, setScreen] = useState(start), [clean, setClean] = useState(() => (saved ? JSON.stringify(bodyOf(screen)) : ''));
  const [part, setPart] = useState('views'), [busy, setBusy] = useState(false);
  const s = screen.settings, set = o => setScreen(x => ({ ...x, settings: { ...x.settings, ...o } }));
  const [chosen, setChosen] = useState(s.views[0]._k), v = s.views.find(x => x._k === chosen) || s.views[0];
  const dirty = JSON.stringify(bodyOf(screen)) !== clean;
  useLeaveGuard(dirty && !busy);
  const nameOf = (x, i) => x.name || (x.board ? boards.find(b => b.id === x.board)?.name : teamName(ctx, x.team)) || `${translateText('Vue')} ${i + 1}`;
  const bad = LEVELS.some(([id]) => s.levels[id]?.warn && s.levels[id]?.bad && s.levels[id].warn > s.levels[id].bad);
  const missing = !screen.name.trim() ? 'Donne un nom à l\'écran pour l\'enregistrer.' : screen.sharing === 'team' && !screen.teamId ? 'Choisis l\'équipe avec qui partager.' : s.views.some(x => !x.board && !x.blocks.length) ? 'Une vue n\'affiche rien : choisis au moins un bloc.' : bad ? 'Le seuil orange doit venir avant le rouge.' : '';
  const save = async () => {
    setBusy(true);
    try {
      const r = saved ? await api.put(`/dashboards/screens/${saved.id}`, bodyOf(screen)) : await api.post('/dashboards/screens', bodyOf(screen));
      setScreens(r.data.screens || []); setClean(JSON.stringify(bodyOf(screen))); toast.success('Écran enregistré');
      if (!saved && r.data.id) navigate(`/tableaux/ecrans/${r.data.id}`, { replace: true }); else setBusy(false);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const remove = async () => {
    if (!await ask(`Supprimer l'écran « ${saved.name} » ?`)) return;
    setBusy(true);
    try { const r = await api.delete(`/dashboards/screens/${saved.id}`); setScreens(r.data.screens || []); toast.success('Écran supprimé'); navigate('/tableaux/ecrans'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const add = () => { const made = key(view()); set({ views: [...s.views, made] }); setChosen(made._k); };
  const levels = LEVELS.filter(([id]) => s.levels[id]?.warn || s.levels[id]?.bad).length;
  const folds = [
    { id: 'views', title: 'Vues', summary: s.views.length > 1 ? `${s.views.length} vues, ${s.seconds} s chacune` : 'Une seule vue, sans rotation', content: (
      <div className="space-y-3">
        <SortableList items={s.views} keyOf={x => x._k} nameOf={nameOf} label="Vues de l'écran" onMove={(a, b) => set({ views: moved(s.views, a, b) })}>
          {(x, i) => (
            <span className="flex items-center gap-1">
              <button type="button" aria-pressed={x === v} onClick={() => setChosen(x._k)} className={`min-w-0 flex-1 text-left px-1.5 py-1.5 text-xs wrap-anywhere ${x === v ? 'font-semibold text-primary-light' : 'text-ink-2 hover:text-ink-1'}`} translate="no">{nameOf(x, i)}</button>
              {s.views.length > 1 && <button type="button" onClick={() => set({ views: s.views.filter(y => y !== x) })} aria-label={`Retirer la vue : ${nameOf(x, i)}`} className="tap p-1.5 text-ink-3 hover:text-red-400"><Trash2 size={13} /></button>}
            </span>)}
        </SortableList>
        <button type="button" onClick={add} disabled={s.views.length >= MAX} className={SECONDARY}><Plus size={12} aria-hidden="true" />Ajouter une vue</button>
        <section aria-label="Vue choisie" className="rounded-xl border border-overlay/8 p-3"><ViewPanel key={v._k} v={v} ctx={ctx} boards={boards} onChange={x => set({ views: s.views.map(y => (y._k === x._k ? x : y)) })} /></section>
      </div>) },
    { id: 'levels', title: 'Seuils', summary: levels ? `${levels} chiffre(s) colorés selon leur seuil` : 'Aucun chiffre coloré', content: <Levels levels={s.levels} onChange={l => set({ levels: l })} /> },
    { id: 'display', title: 'Affichage', summary: SIZES[s.size][0], content: (
      <div className="space-y-3">
        <label className="block"><span className="block text-xs text-ink-3 mb-1">Taille du texte</span><select value={s.size} onChange={e => set({ size: e.target.value })} className={INPUT}>{Object.entries(SIZES).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="block"><span className="block text-xs text-ink-3 mb-1">Durée de chaque vue</span><select value={s.seconds} onChange={e => set({ seconds: Number(e.target.value) })} className={INPUT}>{[...new Set([10, 20, 30, 60, 120, 300, 600, s.seconds])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{n < 60 ? `${n} secondes` : `${n / 60} minute(s)`}</option>)}</select></label>
        <label className="flex items-start gap-2 text-xs text-ink-2"><input type="checkbox" checked={s.hideSubjects} onChange={e => set({ hideSubjects: e.target.checked })} className="mt-0.5 accent-primary" /><span>Ne pas montrer le sujet des tickets (des visiteurs passent devant l'écran)</span></label>
      </div>) },
    { id: 'share', title: 'Nom et partage', summary: SHARING[screen.sharing], content: (
      <div className="space-y-3">
        <label className="block"><span className="block text-xs text-ink-3 mb-1">Nom de l'écran</span><input value={screen.name} onChange={e => setScreen({ ...screen, name: e.target.value })} maxLength={60} className={INPUT} /></label>
        <SharePanel value={screen} was={saved?.sharing} ctx={ctx} onChange={o => setScreen({ ...screen, ...o })} what="L'écran montre ce que voit le compte connecté dessus : choisis un compte qui n'a pas accès aux tickets confidentiels." />
      </div>) },
    ...(saved ? [{ id: 'versions', title: 'Versions précédentes', content: <Versions url={`/dashboards/screens/${saved.id}/versions`} saved={saved.updatedAt} say={x => `${x.settings?.views?.length || 0} vue(s)`}
      onTake={x => { const o = open({ ...screen, name: x.name, settings: x.settings }); setScreen(o); setChosen(o.settings.views[0]._k); toast.success('Version reprise ici, à enregistrer'); }} /> }] : []),
  ];
  return (
    <EditorPage list="/tableaux/ecrans" listLabel="Écrans muraux" title={screen.name || 'Nouvel écran'} dirty={dirty} previewLabel="Réglages" scroll
      actions={<>
        {saved && <a href={`/noc?ecran=${saved.id}`} className={SECONDARY}><ExternalLink size={12} aria-hidden="true" />Afficher</a>}
        {saved && <button type="button" onClick={remove} disabled={busy} aria-label="Supprimer cet écran" className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} /></button>}
        <button type="button" onClick={save} disabled={busy || !!missing || (!!saved && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer l'écran</button>
      </>}
      preview={<Folds heading="h3" items={folds} open={part} onOpen={setPart} />}>
      {missing && <p className="text-xs text-amber-400">{missing}</p>}
      <section aria-label="Ce que l'écran montrera" className="space-y-2">
        <p className="text-xs text-ink-3"><span>Aperçu, avec tes chiffres de maintenant :</span> <strong className="font-semibold text-ink-1" translate="no">{nameOf(v, s.views.indexOf(v))}</strong></p>
        <div className="rounded-2xl border border-overlay/10 bg-base p-4 overflow-x-auto" style={{ zoom: 0.75 * SIZES[s.size][1] }}><Preview v={v} s={s} boards={boards} /></div>
      </section>
    </EditorPage>
  );
}
