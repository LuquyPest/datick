// NOC mode (v12, ROADMAP 3.7): a wall screen of the support right now, large and readable from a
// distance, without the menu. Read from GET /api/analytics/noc every 30 seconds and a few seconds
// after a ticket changes (SSE). Full screen with the button or the F key; Échap leaves it.
// v21.4: « ecran » in the address shows a screen of the space (utils/wallScreens.js): its views one after
// the other, held or passed by hand. Without it, what it always showed.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Maximize2, Minimize2, ArrowLeft, ChevronLeft, ChevronRight, Pause, Play, Settings2 } from 'lucide-react';
import api from '../api';
import { useSSECtx } from '../context/SSEContext';
import { fmtTime } from '../utils/format';
import { isSingleKey, singleKeysOn } from '../utils/displayPrefs';
import BlockGrid from '../components/boards/BlockGrid';
import useBlocks from '../components/boards/useBlocks';
import WallView from '../components/boards/WallView';
import { DEFAULTS, SIZES } from '../components/boards/wall';

const REFRESH_MS = 30000;
const BTN = 'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold bg-surface border border-overlay/8 hover:text-ink-1 text-ink-2';

function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

// A board shown on the wall
function BoardWall({ board, hideSubjects }) {
  const { data, failed } = useBlocks(board.widgets, REFRESH_MS);
  return <>{failed && <p role="alert" className="mb-3 text-lg text-red-400">Connexion perdue, nouvel essai dans 30 s</p>}<BlockGrid widgets={board.widgets} data={data} still hideSubjects={hideSubjects} /></>;
}

export default function Noc() {
  const sse = useSSECtx();
  const [params, setParams] = useSearchParams(), wanted = params.get('ecran');
  const [list, setList] = useState(null), [boards, setBoards] = useState([]);
  const [got, setGot] = useState({}); // team → figures: a view that comes back shows what it had, then the new ones
  const [error, setError] = useState(false);
  const [full, setFull] = useState(() => !!document.fullscreenElement);
  const [at, setAt] = useState(0), [held, setHeld] = useState(false);
  const [, setTick] = useState(0);
  const timer = useRef(null);

  useEffect(() => {
    let live = true;
    const read = (url, key) => api.get(url).then(r => (Array.isArray(r.data?.[key]) ? r.data[key] : []));
    const go = () => { read('/dashboards/screens', 'screens').then(l => { if (live) setList(l); }).catch(() => { if (live) setList(l => l || []); }); if (wanted) read('/dashboards', 'boards').then(l => { if (live) setBoards(l); }).catch(() => {}); };
    go();
    // A screen changed from a desk reaches the wall without touching it
    const id = setInterval(go, 5 * 60000);
    return () => { live = false; clearInterval(id); };
  }, [wanted]);
  const screen = wanted && list ? list.find(s => String(s.id) === wanted) || null : null;
  const settings = useMemo(() => (screen ? { ...DEFAULTS, ...screen.settings } : DEFAULTS), [screen]);
  const views = settings.views, index = Math.min(at, views.length - 1), view = views[index];
  const ready = !wanted || list !== null;
  const team = view.team || '', data = got[team];

  const load = useCallback(() => {
    api.get('/analytics/noc', team ? { params: { team } } : undefined).then(r => { setGot(g => ({ ...g, [team]: r.data })); setError(false); }).catch(() => setError(true));
  }, [team]);

  useEffect(() => {
    if (!ready || view.board) return undefined;
    load();
    const id = setInterval(load, REFRESH_MS);
    const clock = setInterval(() => setTick(t => t + 1), 1000 * 15);
    return () => { clearInterval(id); clearInterval(clock); clearTimeout(timer.current); };
  }, [load, ready, view.board]);

  // A ticket changed: reload a little later (several changes at once give one reading)
  useEffect(() => {
    const bus = sse?.bus?.current;
    if (!bus || !ready || view.board) return undefined;
    const soon = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 3000); };
    const types = ['ticket', 'new_ticket', 'assigned', 'resync'];
    types.forEach(t => bus.addEventListener(t, soon));
    return () => types.forEach(t => bus.removeEventListener(t, soon));
  }, [sse, load, ready, view.board]);

  const turn = useCallback(step => setAt(i => (Math.min(i, views.length - 1) + step + views.length) % views.length), [views.length]);
  useEffect(() => {
    if (held || views.length < 2) return undefined;
    const id = setTimeout(() => turn(1), settings.seconds * 1000);
    return () => clearTimeout(id);
  }, [held, index, views.length, settings.seconds, turn]);

  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement);
    const onKey = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (views.length > 1 && ['ArrowLeft', 'ArrowRight'].includes(e.key) && !e.target.closest?.('[role="region"]')) { turn(e.key === 'ArrowRight' ? 1 : -1); return; }
      if (e.key.toLowerCase() !== 'f' || (isSingleKey(e) && !singleKeysOn())) return;
      toggleFull();
    };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('fullscreenchange', onChange); window.removeEventListener('keydown', onKey); };
  }, [views.length, turn]);

  // A screen of the space stays lit, where the browser allows it
  useEffect(() => {
    if (!screen || !navigator.wakeLock) return undefined;
    let lock = null, live = true;
    const hold = () => { if (!document.hidden) navigator.wakeLock.request('screen').then(l => { if (live) lock = l; else l.release(); }).catch(() => {}); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { live = false; document.removeEventListener('visibilitychange', hold); lock?.release().catch(() => {}); };
  }, [screen]);

  const board = view.board ? boards.find(b => b.id === view.board) : null;
  const teamName = data?.teams?.find(t => t.id === view.team)?.name;
  const label = view.name || board?.name || teamName;
  const choose = id => { setAt(0); setParams(p => { const n = new URLSearchParams(p); if (id) n.set('ecran', id); else n.delete('ecran'); return n; }, { replace: true }); };
  return (
    <main className="min-h-screen bg-base text-ink-1 p-6 space-y-5" style={settings.size === 'normal' ? undefined : { zoom: SIZES[settings.size][1] }}>
      <header className="flex flex-wrap items-center gap-4">
        {!full && (
          <Link to="/analytics" className="flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink-1">
            <ArrowLeft size={16} /> Analytiques
          </Link>
        )}
        <h1 className={`text-2xl font-bold flex-1 min-w-48 wrap-anywhere ${screen ? 'basis-96' : ''}`}>{screen ? <span translate="no">{screen.name}</span> : 'Mode NOC'}{screen && label && <span className="text-ink-3 font-semibold" translate="no"> · {label}</span>}</h1>
        {!view.board && <p className={error && screen ? 'text-lg' : 'text-sm text-ink-3'} aria-live="polite">
          {error ? <span className="text-red-400">Connexion perdue, nouvel essai dans 30 s</span> : data ? `Mis à jour à ${fmtTime(data.generatedAt, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Chargement…'}
        </p>}
        {views.length > 1 && (
          <div role="group" aria-label="Vues de l'écran" className="flex items-center gap-1">
            <button type="button" onClick={() => turn(-1)} aria-label="Vue précédente" className={BTN}><ChevronLeft size={14} /></button>
            <span className="text-sm text-ink-3 tabular-nums px-1">{`Vue ${index + 1} sur ${views.length}`}</span>
            <button type="button" onClick={() => turn(1)} aria-label="Vue suivante" className={BTN}><ChevronRight size={14} /></button>
            <button type="button" onClick={() => setHeld(h => !h)} className={BTN}>{held ? <><Play size={14} /> Reprendre la rotation</> : <><Pause size={14} /> Arrêter la rotation</>}</button>
          </div>
        )}
        {!full && list?.length > 0 && (
          <select value={screen ? String(screen.id) : ''} onChange={e => choose(e.target.value)} aria-label="Écran mural affiché" className="max-w-full px-3 py-1.5 rounded-lg text-sm bg-surface border border-overlay/8 text-ink-2">
            <option value="">Affichage par défaut</option>{list.map(s => <option key={s.id} value={s.id} translate="no">{s.name}</option>)}
          </select>
        )}
        {!full && <Link to={screen ? (screen.mine ? `/tableaux/ecrans/${screen.id}` : '/tableaux/ecrans') : '/tableaux/ecrans/nouveau'} className={BTN}><Settings2 size={14} /> {screen ? 'Régler l\'écran' : 'Créer un écran'}</Link>}
        <button type="button" onClick={toggleFull} className={BTN}>
          {full ? <><Minimize2 size={14} /> Quitter le plein écran</> : <><Maximize2 size={14} /> Plein écran</>}
        </button>
      </header>
      {wanted && list && !screen && <p role="alert" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-base text-ink-1">Cet écran n'existe plus, ou n'est plus partagé avec toi. Voici l'affichage par défaut.</p>}
      {ready && (view.board ? (board ? <BoardWall key={board.id} board={board} hideSubjects={settings.hideSubjects} /> : <p className="text-lg text-ink-3">Le tableau de cette vue n'est pas partagé avec toi.</p>)
        : data && <WallView data={data} blocks={view.blocks} levels={settings.levels} hideSubjects={settings.hideSubjects} flag={!!screen} />)}
    </main>
  );
}
