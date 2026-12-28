import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import PlanningView from './planning/PlanningView';
import SharedList from './planning/SharedList';
import SharedNew from './planning/SharedNew';
import SharedRecord from './planning/SharedRecord';

// Planning (v5.4, utils/planning.js). v22.3: /planning still opens the calendar; the shared plannings
// (« Astreinte », « Permanence »…) have their list and their record beside it
export default function Planning() {
  return (
    <Routes>
      <Route index element={<PlanningView />} />
      <Route path="communs" element={<SharedList />} />
      <Route path="communs/nouveau" element={<SharedNew />} />
      <Route path="communs/:planningId" element={<SharedRecord />} />
      <Route path="*" element={<Navigate to="/planning" replace />} />
    </Routes>
  );
}
