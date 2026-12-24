import React, { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import api from '../api';
import { Loading, useBoardContext } from '../components/boards/parts';
import BoardView from './boards/BoardView';
import BoardList from './boards/BoardList';
import BoardTemplates from './boards/BoardTemplates';
import BoardEditor from './boards/BoardEditor';
import ScreenList from './boards/ScreenList';
import ScreenEditor from './boards/ScreenEditor';

// Tableaux de bord (v5.6, utils/dashboards.js). v21.4: /tableaux still opens a board; beside it the list of
// all of them, the ones ready to use, the editor where the real figures are seen, and the wall screens
export default function Boards() {
  const ctx = useBoardContext();
  const [boards, setBoards] = useState(null), [screens, setScreens] = useState(null), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const read = (url, key, set) => api.get(url).then(r => { if (live) set(Array.isArray(r.data?.[key]) ? r.data[key] : []); }).catch(() => { if (live) set(s => s || false); });
    read('/dashboards', 'boards', setBoards); read('/dashboards/screens', 'screens', setScreens);
    return () => { live = false; };
  }, [tick]);
  if (boards === false) return <div role="alert" className="p-6 text-sm text-ink-3">Les tableaux ne répondent pas. <button type="button" onClick={() => { setBoards(null); setTick(t => t + 1); }} className="text-primary-light underline">Réessayer</button></div>;
  if (!boards || screens === null) return <Loading />;
  const p = { ctx, boards, setBoards, screens: screens || [], setScreens };
  return (
    <Routes>
      <Route index element={<BoardView {...p} />} />
      <Route path="tous" element={<BoardList {...p} />} />
      <Route path="modeles" element={<BoardTemplates {...p} />} />
      <Route path="nouveau" element={<BoardEditor {...p} />} />
      <Route path="ecrans" element={<ScreenList {...p} />} />
      <Route path="ecrans/:screenId" element={<ScreenEditor {...p} />} />
      <Route path=":boardId" element={<BoardView {...p} />} />
      <Route path=":boardId/modifier" element={<BoardEditor {...p} />} />
      <Route path="*" element={<Navigate to="/tableaux" replace />} />
    </Routes>
  );
}
