import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { History } from 'lucide-react';
import api from '../api';
import { useAuth } from '../App';
import DataList from '../components/DataList';
import Waiting from '../components/Waiting';
import { fmtDate } from '../utils/format';

// The sign-ins: one's own, and for a founder those of the members of the space. v21.3: what is unusual
// is said (utils/signins.js) from the same rows
const PILL = 'inline-block px-2 py-0.5 rounded-full text-[11px] font-medium';
const AMBER = 'bg-amber-500/10 text-amber-400', RED = 'bg-red-500/10 text-red-400';
const STATUS = {
  success: ['Succès', 'bg-emerald-500/10 text-emerald-400'], '2fa_required': ['Code demandé', AMBER], blocked: ['Bloqué', RED],
  disabled: ['Compte désactivé', RED], sso_required: ['SSO de l\'organisation exigé', AMBER],
};
const FLAGS = { repeated: ['Échecs répétés', RED], blocked: ['Trop de codes faux', RED], unfinished: ['Abandonnée au code', AMBER], refused: ['Refusée', AMBER], device: ['Nouvel appareil', 'bg-primary/10 text-primary-light'] };
const WEEK = 7 * 86400e3;
const words = founder => {
  const check = founder ? 'Demande à la personne si c\'était bien elle.' : 'Si ce n\'était pas toi, change ton mot de passe.';
  return {
    repeated: ['Échecs répétés sur un même compte', check, '/login-logs?inhabituel=repeated', 'Voir les connexions'],
    blocked: ['Connexions bloquées après trop de codes faux', check, '/login-logs?inhabituel=blocked', 'Voir les connexions'],
    device: ['Connexions depuis un nouvel appareil', check, '/login-logs?inhabituel=device', 'Voir les connexions'],
  };
};

export default function LoginLogs() {
  const { user } = useAuth(), founder = user?.role === 'fondateur';
  const [rows, setRows] = useState(null), [failed, setFailed] = useState(false), [tick, setTick] = useState(0);
  useEffect(() => { let on = true; setFailed(false); api.get('/login-logs', { params: { limit: 200 } }).then(r => on && setRows(Array.isArray(r.data) ? r.data : [])).catch(() => on && setFailed(true)); return () => { on = false; }; }, [tick]);
  const waiting = useMemo(() => {
    const recent = (rows || []).filter(r => Date.now() - new Date(r.created_at) < WEEK), of = id => recent.filter(r => r.flags?.includes(id) && (id !== 'blocked' || !r.flags.includes('repeated'))); // said once
    return ['repeated', 'blocked', 'device'].map(id => ({ id, level: id === 'device' ? 'info' : 'warn', n: of(id).length, at: of(id)[0]?.created_at })).filter(x => x.n);
  }, [rows]);
  const people = useMemo(() => [...new Map((rows || []).map(r => [r.user_id, r.username || r.user_id]))].map(([value, label]) => ({ value, label })), [rows]);
  const filters = useMemo(() => [
    { id: 'inhabituel', label: 'Inhabituel', options: Object.entries(FLAGS).map(([value, [label]]) => ({ value, label })), match: (r, v) => !!r.flags?.includes(v) },
    { id: 'statut', label: 'Statut', options: Object.entries(STATUS).map(([value, [label]]) => ({ value, label })), match: (r, v) => r.status === v },
    ...(founder ? [{ id: 'personne', label: 'Personne', options: people, match: (r, v) => r.user_id === v }] : []),
  ], [founder, people]);
  const columns = useMemo(() => [
    { id: 'user', label: 'Personne', text: r => r.username || r.user_id, render: r => <span translate="no">{r.username || r.user_id}</span> },
    { id: 'status', label: 'Statut', text: r => STATUS[r.status]?.[0] || r.status, render: r => <span className={`${PILL} ${STATUS[r.status]?.[1] || ''}`}>{STATUS[r.status]?.[0] || r.status}</span> },
    { id: 'flags', label: 'Inhabituel', text: r => (r.flags || []).map(f => FLAGS[f]?.[0]).filter(Boolean).join(', '), render: r => r.flags?.length > 0 && <span className="inline-flex flex-wrap gap-1 justify-end sm:justify-start">{r.flags.map(f => FLAGS[f] && <span key={f} className={`${PILL} ${FLAGS[f][1]}`}>{FLAGS[f][0]}</span>)}</span> },
    { id: 'device', label: 'Appareil', text: r => r.device || '' },
    { id: 'date', label: 'Date', sort: r => new Date(r.created_at).getTime(), text: r => fmtDate(r.created_at), render: r => <time className="tabular-nums whitespace-nowrap">{fmtDate(r.created_at)}</time> },
    { id: 'ip', label: 'Adresse IP', off: true, text: r => r.ip || '', render: r => r.ip && <span translate="no" className="font-mono wrap-anywhere">{r.ip}</span> },
    { id: 'account', label: 'Identifiant du compte', off: true, text: r => r.user_id, render: r => <span translate="no" className="font-mono wrap-anywhere">{r.user_id}</span> },
  ], []);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2"><History size={20} className="text-primary-light" aria-hidden="true" /> Connexions</h1>
        <p className="text-sm text-ink-3 mt-1">{founder ? 'Les 200 dernières connexions des membres de l\'espace.' : 'Tes 200 dernières connexions.'} <Link to="/reglages/profil?partie=securite" className="text-primary-light underline">Sécurité de mon compte</Link></p>
      </div>
      {failed ? <p role="alert" className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-10 text-center text-sm text-ink-3">La liste ne répond pas. <button type="button" onClick={() => setTick(n => n + 1)} className="text-primary-light underline">Réessayer</button></p> : <>
        {rows?.length > 0 && <Waiting items={waiting} words={words(founder)} calm="Rien d'inhabituel ces sept derniers jours." />}
        <DataList id="signins" label="Connexions" rows={rows} columns={columns} filters={filters} defaultSort="date:desc" searchLabel="Personne ou appareil" empty={<p>Aucune connexion enregistrée.</p>} />
      </>}
    </div>
  );
}
