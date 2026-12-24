import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Gauge } from 'lucide-react';
import api from '../api';
import GoalBar from '../components/activity/GoalBar';
import Moves from '../components/home/Moves';
import SpaceFigures from '../components/home/SpaceFigures';
import Today from '../components/home/Today';
import { CARD } from '../components/home/shared';
import TodoNow from '../components/TodoNow';
import { useSSE } from '../hooks/useSSE';
import { fmtDay } from '../utils/format';

// v21: the home page follows the day: what waits for me, what the day still holds, what the others changed
// on my tickets; then my month, and the figures of the space gathered under one heading.
function MyMonth() {
  const [goal, setGoal] = useState(null);
  useEffect(() => { api.get('/goals').then(r => setGoal(r.data?.enabled ? r.data : null)).catch(() => {}); }, []);
  return (
    <section aria-labelledby="mon-mois" data-home="month" className={`${CARD} p-4 flex flex-wrap items-center gap-x-6 gap-y-3`}>
      <h2 id="mon-mois" className="flex items-center gap-2 text-sm font-semibold text-ink-1"><Gauge size={16} className="text-primary-light" aria-hidden="true" />{goal ? 'Objectif du mois' : 'Mes chiffres'}</h2>
      {goal ? <div className="flex-1 min-w-56"><GoalBar goal={goal} /></div> : <p className="flex-1 min-w-56 text-xs text-ink-3">Réponses, fermetures, délais et notes, comparés à la période d'avant et à l'équipe.</p>}
      <Link to="/activite" className="inline-flex items-center gap-1 text-xs font-medium text-primary-light hover:underline">Ouvrir « Mon activité »<ArrowRight size={13} aria-hidden="true" /></Link>
    </section>
  );
}

export default function Dashboard() {
  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'default') return undefined;
    // v15.0: at the first click — Firefox and Safari refuse a question nobody's action asked for
    const ask = () => { Notification.requestPermission(); };
    window.addEventListener('click', ask, { once: true });
    return () => window.removeEventListener('click', ask);
  }, []);

  useSSE({
    new_ticket: data => {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Nouveau ticket', { body: `${data.ownerTag}${data.subject ? ` — ${data.subject}` : ''}`, icon: '/favicon.ico' });
      }
    },
  });

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="page-header flex flex-wrap items-baseline gap-x-3">
        <h1>Accueil</h1>
        <p className="text-sm text-ink-3 first-letter:uppercase">{fmtDay(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </div>
      <TodoNow />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start"><Today /><Moves /></div>
      <MyMonth />
      <SpaceFigures />
    </div>
  );
}
