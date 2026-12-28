import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../App';
import Overview from './satisfaction/Overview';
import Responses from './satisfaction/Responses';
import ResponsePage from './satisfaction/ResponsePage';
import SurveyEditor from './satisfaction/SurveyEditor';

// v22.2: what is asked, what was answered, what is done about it (utils/satisfaction.js, utils/surveys.js).
// The figures are for everyone, as in the reports; the answers for who sees the tickets
export default function Satisfaction() {
  const { user } = useAuth(), can = perm => user?.role === 'fondateur' || !!user?.permissions?.includes(perm);
  const rights = { reads: can('view_tickets'), handles: can('view_tickets') && can('reply_ticket'), exports: can('view_audit'), manages: can('manage_settings'), me: user?.id };
  return (
    <Routes>
      <Route index element={<Overview rights={rights} />} />
      {rights.reads && <Route path="reponses" element={<Responses key="all" rights={rights} />} />}
      {rights.reads && <Route path="a-traiter" element={<Responses key="low" rights={rights} low />} />}
      {rights.reads && <Route path="reponses/:id" element={<ResponsePage rights={rights} />} />}
      <Route path="enquete" element={<SurveyEditor rights={rights} />} />
      <Route path="*" element={<Navigate to="/satisfaction" replace />} />
    </Routes>
  );
}
