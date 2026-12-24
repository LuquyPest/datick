import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../App';

// /staff. v16.3: the figures of the team are in Équipe → Statistiques, where the address leads the
// founders; v21: one's own are in « Mon activité », with everything this page showed
export default function Staff() {
  const { user } = useAuth();
  return <Navigate to={user?.role === 'fondateur' ? '/reglages/equipe?tab=stats' : '/activite?periode=month'} replace />;
}
