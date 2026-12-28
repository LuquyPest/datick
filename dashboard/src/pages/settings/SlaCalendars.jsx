import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ChevronRight, Loader2, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { PRIMARY } from '../../components/RecordPage';
import { CARD, FIELD, PILL, short } from '../../components/sla/shared';

// Réglages → SLA et horaires → Horaires (v5.1; v19.0: the calendars of the space at a glance, each opened
// alone on its page, pages/CalendarPage.jsx). The space uses one; a team, an organisation or a contract
// can have its own.
const reopening = d => fmtDate(d, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
const count = (n, one) => n > 0 && <span key={one}>{`${n} ${one}`}</span>;

export default function SlaCalendars() {
  const [data, setData] = useState(null), [busy, setBusy] = useState(false);
  const load = () => api.get('/calendars').then(r => setData(r.data)).catch(() => setData(false));
  useEffect(() => { load(); }, []);
  if (data === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (data === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const choose = async id => {
    setBusy(true);
    try { await api.patch('/config', { calendarId: id ? Number(id) : null, expected: { calendarId: data.spaceCalendarId || null } }); toast.success('Horaires de l\'espace enregistrés'); await load(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); if (err.response?.status === 409) await load(); }
    setBusy(false);
  };
  const year = new Date().getFullYear(), list = data.calendars || [];
  const left = c => c.closed.filter(x => x.to >= new Date().toISOString().slice(0, 10)).length;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1"><span className="block text-xs text-ink-3">Horaires de l'espace</span>
          <select value={data.spaceCalendarId || ''} disabled={busy} onChange={e => choose(e.target.value)} className={`${FIELD} py-2 min-w-56`}><option value="">Toujours ouvert</option>{list.map(c => <option key={c.id} value={c.id} translate="no">{c.name}</option>)}</select></label>
        <p className="flex-1 min-w-60 text-xs text-ink-3 pb-1">Quand le support est ouvert, et quand le temps des objectifs compte. Une équipe, une organisation ou un contrat peut avoir ses propres horaires.</p>
        <Link to={list.length ? '/reglages/horaires/nouveau' : '/reglages/modeles-sla#horaires-prets'} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau calendrier</Link>
      </div>
      {!list.length ? (
        <div className="rounded-2xl border border-dashed border-overlay/12 px-6 py-12 text-center text-sm text-ink-3"><p>Pas encore d'horaires : le support est considéré ouvert tout le temps.</p><Link to="/reglages/modeles-sla#horaires-prets" className="mt-2 inline-block text-xs text-primary-light underline">Partir d'horaires prêts</Link></div>
      ) : (
        <ul className="space-y-3">
          {list.map(c => {
            const u = c.usedBy || { space: false, teams: [], organizations: [], contracts: [] }, uses = [u.space && <span key="space">L'espace</span>, u.chat && <span key="chat">Le chat du site</span>, count(u.teams.length, 'équipe(s)'), count(u.organizations.length, 'organisation(s)'), count(u.contracts.length, 'contrat(s)')].filter(Boolean);
            return (
              <li key={c.id} className={`${CARD} relative flex flex-wrap items-center gap-x-6 gap-y-2 hover:border-overlay/20`}>
                <CalendarClock size={18} className="shrink-0 text-primary-light" aria-hidden="true" />
                <div className="flex-1 min-w-52">
                  <h2 className="text-sm font-semibold text-ink-1"><Link to={`/reglages/horaires/${c.id}`} translate="no" className="after:absolute after:inset-0 hover:text-primary-light wrap-anywhere">{c.name}</Link></h2>
                  <p className="text-xs text-ink-3"><span translate="no">{c.timezone}</span>{' · '}<span>{c.weekMinutes ? `${short(c.weekMinutes)} par semaine` : 'Aucune heure ouverte'}</span></p>
                </div>
                <div className="text-xs text-ink-3 min-w-40"><p className="text-[11px]">Où il sert</p><p className="text-ink-2">{uses.length ? uses.map((x, i) => <React.Fragment key={i}>{i > 0 && ', '}{x}</React.Fragment>) : <span className="text-ink-3">Nulle part</span>}</p></div>
                <div className="text-xs text-ink-3 min-w-32"><p className="text-[11px]">Jours fermés à venir</p><p className={left(c) ? 'text-ink-2' : 'text-amber-400'}>{left(c) || `Aucun en ${year}`}</p></div>
                <div className="text-xs text-ink-3 min-w-36"><span className={`${PILL} ${c.openNow ? 'bg-emerald-500/10 text-emerald-400' : 'bg-overlay/6 text-ink-3'}`}>{c.openNow ? 'Ouvert en ce moment' : 'Fermé en ce moment'}</span>{!c.openNow && c.nextOpening && <p className="mt-1"><span>Réouverture :</span>{' '}<time>{reopening(c.nextOpening)}</time></p>}</div>
                <ChevronRight size={15} className="text-ink-4 shrink-0" aria-hidden="true" />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
