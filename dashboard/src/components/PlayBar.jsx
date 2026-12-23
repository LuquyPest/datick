import React, { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, ListVideo, X } from 'lucide-react';
import { useAuth } from '../App';
import { isCurrent, movePlay, quitPlay, remaining, setAuto, startPlay, useAuto, usePlay } from '../utils/playQueue';

// v15.2: above the ticket while a list is handled one after the other (utils/playQueue.js): which list,
// where in it, back, pass, leave. At the end, what was done and what was passed over.
const BTN = 'inline-flex min-h-7.5 items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-overlay/10 text-ink-2 hover:text-ink-1 hover:bg-overlay/6';
const MAIN = 'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-primary-light';

export default function PlayBar() {
  const { user } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const play = usePlay(user), auto = useAuto();
  const box = useRef(null);
  const at = play?.at, ended = play?.ended;
  // The ticket left took the focus with it: the bar takes it, the keyboard goes on from there
  useEffect(() => { if (at !== undefined && (!document.activeElement || document.activeElement === document.body)) box.current?.focus({ preventScroll: true }); }, [at, ended]);
  if (!play) return null;
  const total = play.ids.length, current = play.ids[play.at], here = isCurrent(play, id);
  const left = remaining(play), done = play.ids.filter(x => play.marks[x] === 'done').length;
  const before = play.ids.slice(0, play.at).some(x => !['busy', 'gone'].includes(play.marks[x])); // one to go back to
  const position = `${play.at + 1} sur ${total}`;
  const quit = <button type="button" onClick={() => quitPlay(navigate)} className={BTN}><X size={13} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Quitter</span></button>;
  return (
    <section ref={box} tabIndex={-1} aria-label="Traitement à la suite" data-play
      className="relative shrink-0 flex flex-wrap items-center gap-x-3 gap-y-2 pl-14 lg:pl-4 pr-3 py-2 border-b border-primary/25 bg-primary/8 text-xs focus:outline-hidden">
      <span className="absolute left-0 bottom-0 h-0.5 bg-primary transition-[width]" style={{ width: `${((play.ended ? total : play.at + 1) / total) * 100}%` }} aria-hidden="true" />
      <p role="status" className="flex items-center gap-2 min-w-0 mr-auto">
        {play.ended ? <CheckCircle2 size={15} className="text-emerald-400 shrink-0" aria-hidden="true" /> : <ListVideo size={15} className="text-primary-light shrink-0" aria-hidden="true" />}
        {play.ended ? <><span className="font-semibold text-ink-1">Liste terminée</span><span className="text-ink-2">{`${done} traité(s), ${left.length} passé(s)`}</span></> : (
          <>
            <span className="font-semibold text-ink-1 tabular-nums whitespace-nowrap">{position}</span>
            <span className="text-ink-2 truncate max-w-40 sm:max-w-64" translate={play.custom ? 'no' : undefined}>{play.label}</span>
            {!here && <span className="text-amber-300">en pause</span>}
          </>
        )}
      </p>
      {play.ended ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {left.length > 0 && <button type="button" onClick={() => startPlay({ user, navigate, ids: left, label: play.label, custom: play.custom, back: play.back, openOnly: play.openOnly })} className={BTN}>{`Reprendre les ${left.length} passé(s)`}</button>}
          <button type="button" onClick={() => quitPlay(navigate)} className={MAIN}>Revenir à la liste</button>
        </div>
      ) : here ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1.5 text-ink-2 mr-1.5 py-1" title="Après une réponse ou une fermeture, le ticket suivant s'ouvre tout seul">
            <input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} className="accent-primary" />Suivant automatique
          </label>
          {before && <button type="button" onClick={() => movePlay({ user, navigate, step: -1 })} className={BTN}><ChevronLeft size={13} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Précédent</span></button>}
          <button type="button" onClick={() => movePlay({ user, navigate })} className={MAIN}>{play.marks[current] === 'done' ? 'Suivant' : 'Passer'}<ChevronRight size={13} aria-hidden="true" /></button>
          {quit}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => navigate(`/tickets/${current}`)} className={MAIN}>{`Reprendre au ticket #${current}`}</button>
          {quit}
        </div>
      )}
    </section>
  );
}
