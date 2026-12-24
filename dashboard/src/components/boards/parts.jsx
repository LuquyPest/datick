import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Loader2 } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import { fmtDate } from '../../utils/format';
import { INPUT } from '../ObjectPicker';
import { SHARING } from './blocks';

// What the pages of the boards and of the wall screens share
export const BAND = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const list = v => (Array.isArray(v) ? v : []);

// Teams (theirs to share with), organisations, subjects and staff, once
export function useBoardContext() {
  const { user } = useAuth();
  const [ctx, setCtx] = useState({ teams: [], orgs: [], mine: [], subjects: [], staff: [], ready: false });
  useEffect(() => {
    let live = true;
    Promise.all(['/teams', '/organizations', '/teams/mine', '/teams/options', '/tickets/staff'].map(u => api.get(u).then(r => r.data).catch(() => null)))
      .then(([teams, orgs, mine, options, staff]) => { if (live) setCtx({ teams: list(teams), orgs: list(orgs), mine: list(mine), subjects: list(options?.subjects), staff: list(staff), ready: true }); });
    return () => { live = false; };
  }, []);
  return { ...ctx, founder: user?.role === 'fondateur' };
}

const PARTS = [['/tableaux', 'Tableau ouvert'], ['/tableaux/tous', 'Tous les tableaux'], ['/tableaux/ecrans', 'Écrans muraux']];
export function Header({ children }) {
  const { pathname } = useLocation(), here = PARTS.find(p => p[0] === pathname)?.[0] || (pathname === '/tableaux/modeles' ? null : '/tableaux');
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2 mr-auto"><LayoutDashboard size={20} className="text-primary-light" aria-hidden="true" /><span>Tableaux de bord</span></h1>
        {children}
      </div>
      <nav aria-label="Parties des tableaux" className="flex flex-wrap gap-1 border-b border-overlay/8">
        {PARTS.map(([to, label]) => <Link key={to} to={to} aria-current={here === to ? 'page' : undefined} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${here === to ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}</Link>)}
      </nav>
    </>
  );
}
export const Loading = () => <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
export const Missing = ({ to, children, back }) => <div role="alert" className="p-6 text-sm text-ink-3 space-y-2"><p>{children}</p><Link to={to} className="text-primary-light underline">{back}</Link></div>;

export const teamName = (ctx, id) => ctx.teams.find(t => t.id === id)?.name;
export function Shared({ b, ctx }) {
  return <span className="text-xs text-ink-3"><span>{SHARING[b.sharing]}</span>{b.sharing === 'team' && teamName(ctx, b.teamId) && <>{' : '}<span translate="no">{teamName(ctx, b.teamId)}</span></>}{!b.mine && <>{' · '}<span>de</span>{' '}<span translate="no">{b.ownerName || '?'}</span></>}</span>;
}

// Who sees it: one choice, and in words what it gives. was: how it is shared today
export function SharePanel({ value, was, ctx, onChange, what }) {
  const teams = ctx.founder ? ctx.teams : ctx.mine;
  const team = ctx.teams.find(t => t.id === value.teamId);
  const readers = value.sharing === 'space' ? ctx.staff.map(p => p.username) : value.sharing === 'team' ? list(team?.members).map(m => m.username) : [];
  const choices = [['private', 'Pour moi', 'Personne d\'autre ne le voit.'], ['team', 'Avec une équipe', 'Ses membres le voient, toi seul le modifies.'],
    ...(ctx.founder || was === 'space' ? [['space', 'Avec tout le staff', 'Tout le staff le voit, toi seul le modifies.']] : [])];
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold text-ink-2 mb-1.5">Qui le voit</legend>
      {choices.map(([id, label, text]) => (
        <label key={id} className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${value.sharing === id ? 'border-primary/50 bg-primary/8' : 'border-overlay/8'}`}>
          <input type="radio" name="sharing" checked={value.sharing === id} onChange={() => onChange({ sharing: id, teamId: id === 'team' ? value.teamId || teams[0]?.id || null : null })} className="mt-0.5 accent-primary" />
          <span><span className="block font-medium text-ink-1">{label}</span><span className="text-ink-3">{text}</span></span>
        </label>
      ))}
      {value.sharing === 'team' && (teams.length ? (
        <select value={value.teamId || ''} onChange={e => onChange({ sharing: 'team', teamId: Number(e.target.value) || null })} aria-label="Équipe du partage" className={INPUT}>
          <option value="">Choisir…</option>{value.teamId && !teams.some(t => t.id === value.teamId) && <option value={value.teamId}>{team?.name || 'Équipe supprimée'}</option>}{teams.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}
        </select>) : <p className="text-xs text-ink-3">Tu ne fais partie d'aucune équipe.</p>)}
      {readers.length > 0 && <p className="text-xs text-ink-2 wrap-anywhere"><span>{`Vu par ${readers.length} personne(s) :`}</span> <span translate="no">{readers.slice(0, 6).join(', ')}{readers.length > 6 ? '…' : ''}</span></p>}
      <p className="text-xs text-ink-3">{what}</p>
    </fieldset>
  );
}

// The versions kept of a board or a screen; taking one back fills the form, nothing is saved yet
export function Versions({ url, saved, onTake, say }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { let live = true; api.get(url).then(r => { if (live) setRows(list(r.data?.versions)); }).catch(() => { if (live) setRows(false); }); return () => { live = false; }; }, [url, saved]);
  if (rows === null) return <Loader2 size={14} className="animate-spin text-ink-4" />;
  if (!rows) return <p className="text-xs text-ink-3">Indisponible.</p>;
  if (!rows.length) return <p className="text-xs text-ink-3">Les versions commencent au prochain enregistrement.</p>;
  return (
    <ol className="divide-y divide-overlay/6 text-xs">
      {rows.map((v, i) => (
        <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <span className="min-w-0 flex-1 basis-40 text-ink-3"><time className="text-ink-1">{fmtDate(v.at)}</time>{v.by && <>{' · '}<span translate="no">{v.by}</span></>}{' · '}<span>{say(v)}</span></span>
          {i === 0 ? <span className="text-ink-3">En place</span> : <button type="button" onClick={() => onTake(v)} className="text-primary-light hover:underline py-1">Reprendre</button>}
        </li>
      ))}
    </ol>
  );
}
