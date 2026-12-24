import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { ROLE_LABELS } from '../../components/InviteDialog';
import { SECONDARY } from '../../components/RecordPage';
import { fmtDate } from '../../utils/format';
import { permLabel } from '../../utils/permissions';

// v20.2: what was changed in the team and its rights, in words (utils/teamCare.js, read from the journal)
const KINDS = [['', 'Tout'], ['droits', 'Rôles et grades des personnes'], ['grades', 'Grades'], ['groupes', 'Accès par tag'], ['invitations', 'Invitations et accès invités'], ['equipes', 'Équipes'], ['absences', 'Absences']];
const SAID = {
  user_role_change: 'Rôle changé', grade_assign: 'Grade donné', grade_remove: 'Grade retiré', founder_add: 'Nommé fondateur', founder_remove: 'N\'est plus fondateur',
  staff_access_granted: 'Entré dans l\'équipe par son rôle Discord', staff_access_revoked: 'Sorti de l\'équipe : rôle Discord retiré',
  grade_create: 'Grade créé', grade_update: 'Grade modifié', grade_permissions_update: 'Permissions du grade changées', grade_delete: 'Grade supprimé',
  access_role_create: 'Groupe créé', access_role_update: 'Groupe modifié', access_role_members: 'Personnes du groupe changées', access_role_tags: 'Tags du groupe changés', access_role_delete: 'Groupe supprimé',
  invitation_sent: 'Invitation envoyée', invitation_revoked: 'Invitation révoquée', invitation_accepted: 'Invitation acceptée', guest_invite_create: 'Accès invité créé', guest_invite_revoke: 'Accès invité révoqué',
  team_create: 'Équipe créée', team_update: 'Équipe modifiée', team_delete: 'Équipe supprimée',
  absence_create: 'Absence planifiée', absence_delete: 'Absence annulée ou terminée', absence_start: 'Absence commencée', absence_end: 'Retour d\'absence',
};
const List = ({ sign, items, tone, perms }) => items.length > 0 && <span className={tone}>{items.map((x, i) => <React.Fragment key={x}>{i > 0 && ', '}<span aria-hidden="true">{sign}</span><span translate={perms ? undefined : 'no'}>{perms ? permLabel(x) : x}</span></React.Fragment>)}</span>;

function Entry({ e, alone }) {
  const perms = e.action === 'grade_permissions_update', role = e.action === 'user_role_change', away = /^absence_/.test(e.action) && e.from && e.to;
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-4 py-3 text-sm">
      <span className="font-medium text-ink-1">{SAID[e.action] || e.action}</span>
      {e.name && e.name !== e.who?.name && <span translate="no" className="text-ink-1">{e.name}</span>}
      {!alone && e.who && (e.who.id ? <Link to={`/reglages/equipe/${e.who.id}`} translate="no" className="text-primary-light hover:underline">{e.who.name}</Link> : <span translate="no" className="text-ink-2">{e.who.name}</span>)}
      {role && <span className="text-ink-2">{e.from && <><span>{ROLE_LABELS[e.from] || e.from}</span><span aria-hidden="true">{' → '}</span><span className="sr-only">puis</span></>}<span>{ROLE_LABELS[e.to] || e.to}</span></span>}
      {away && <span className="text-ink-2">{`${fmtDate(e.from)} → ${fmtDate(e.to)}`}</span>}
      <List sign="+ " items={e.added} tone="text-emerald-400" perms={perms} /><List sign="− " items={e.removed} tone="text-red-400" perms={perms} />
      <span className="ml-auto text-xs text-ink-3">{e.auto ? <span>Automatique</span> : <span translate="no">{e.by}</span>} · <time>{fmtDate(e.at)}</time></span>
    </li>
  );
}

// user: only what concerns this person
export default function RightsHistory({ user = null }) {
  const [kind, setKind] = useState(''), [d, setD] = useState(null), [busy, setBusy] = useState(false);
  const read = before => api.get('/team-care/history', { params: { kind: kind || undefined, user: user || undefined, before } }).then(r => ({ entries: r.data?.entries || [], more: !!r.data?.more }));
  useEffect(() => { let on = true; setD(null); read().then(x => on && setD(x)).catch(() => on && setD(false)); return () => { on = false; }; }, [kind, user]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = async () => { setBusy(true); try { const x = await read(d.entries.at(-1).id); setD(o => ({ entries: [...o.entries, ...x.entries], more: x.more })); } catch { /* the button stays */ } setBusy(false); };
  return (
    <div className="space-y-3">
      {!user && <label className="flex flex-wrap items-center gap-2 text-sm text-ink-3"><span>Montrer</span>
        <select value={kind} onChange={e => setKind(e.target.value)} className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
      {d === null ? <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /> : d === false ? <p className="text-sm text-ink-3">Indisponible.</p>
        : !d.entries.length ? <p className="text-sm text-ink-3">Rien n'a encore été changé.</p>
          : <ol aria-label="Historique des droits" className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/6">{d.entries.map(e => <Entry key={e.id} e={e} alone={!!user} />)}</ol>}
      {d?.more && <button type="button" onClick={more} disabled={busy} className={SECONDARY}>Voir plus ancien</button>}
    </div>
  );
}
