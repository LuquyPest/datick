import React, { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, RefreshCw, ShieldCheck, Loader2, Star, Clock, Trophy, Ticket, Palmtree } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import api from '../api';
import LanguageToggle from '../components/LanguageToggle';
import InterfacePrefs from '../components/InterfacePrefs';
import Absences from '../components/Absences';
import OfflinePrefs from '../components/OfflinePrefs';
import EmailSignature from '../components/EmailSignature';
import NotificationSettings from '../components/NotificationSettings';
import RecoveryCodes from '../components/RecoveryCodes';
import Switch from '../components/Switch';
import Waiting from '../components/Waiting';
import { useParam } from '../components/Connections';
import { announceReturn } from '../components/LoginMethods';
import Identity, { draftOf } from '../components/profile/Identity';
import Security from '../components/profile/Security';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { offlineAllowed } from '../utils/offlineTickets';
import { fmtDay } from '../utils/format';

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtTime(seconds) {
  if (!seconds || seconds <= 0) return '—';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function getAvatar(profile) {
  if (profile?.profilePictureUrl) return profile.profilePictureUrl;
  if (profile?.discordAvatar)
    return `https://cdn.discordapp.com/avatars/${profile.userId}/${profile.discordAvatar}.webp?size=256`;
  return null;
}

const ROLE_STYLES = {
  fondateur: { text: 'text-violet-300', bg: 'bg-violet-500/10 border-violet-500/20', label: 'Fondateur' },
  support:   { text: 'text-emerald-300', bg: 'bg-emerald-500/10 border-emerald-500/20', label: 'Support' },
  nouveau:   { text: 'text-amber-300',   bg: 'bg-amber-500/10 border-amber-500/20',    label: 'Nouveau' },
};

// ── Sub-components ────────────────────────────────────────────────────────────

function StatCard({ icon: Icon, value, label, sub, subColor }) {
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
          <Icon size={15} className="text-primary-light" />
        </div>
        <p className="min-w-0 wrap-anywhere text-xs text-ink-4 font-medium">{label}</p>
      </div>
      <p className="text-2xl font-bold text-ink-1 tabular-nums leading-none">{value}</p>
      {sub && <p className={`text-xs ${subColor || 'text-ink-4'}`}>{sub}</p>}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-4">
      <h2 className="text-sm font-semibold text-ink-2 border-b border-overlay/6 pb-3">{title}</h2>
      {children}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

// One part at a time, each with its address (v21.2, conception/v21-profil.md)
const PARTS = [['', 'Vue d\'ensemble'], ['identite', 'Identité'], ['securite', 'Sécurité'], ['notifications', 'Notifications'], ['affichage', 'Affichage'], ['absences', 'Absences']];
const at = volet => `/reglages/profil?partie=securite&volet=${volet}`;
// What the account lacks (utils/accountSecurity.js): advice, but the first one
const SAFETY = {
  '2fa-required': ['Double authentification obligatoire', 'Cet espace la demande : active-la pour accéder au dashboard.', at('2fa'), 'Activer'],
  '2fa-off': ['Double authentification désactivée', 'Sans elle, qui obtient ton mot de passe peut entrer.', at('2fa'), 'Activer'],
  'signin-failed': ['Connexions refusées ou abandonnées', 'Quelqu\'un s\'est arrêté au code. Si ce n\'était pas toi, change ton mot de passe.', '/login-logs', 'Voir les connexions'],
  'recovery-none': ['Plus aucun code de secours', 'Sans ton téléphone, tu perdrais l\'accès à ton compte.', at('2fa'), 'Créer des codes'],
  'recovery-low': ['Presque plus de codes de secours', 'Chaque code ne sert qu\'une fois. Crée une nouvelle série.', at('2fa'), 'Créer des codes'],
  'sessions-old': ['Sessions inutilisées depuis 30 jours', 'Ferme celles dont tu ne te sers plus.', at('sessions'), 'Voir les sessions'],
  'one-way': ['Un seul moyen de te connecter', 'S\'il cesse de marcher, tu ne pourras plus entrer.', at('connexion'), 'En ajouter un'],
  'email-none': ['Aucune adresse e-mail confirmée', 'Elle sert à retrouver ton accès et à recevoir des notifications.', at('connexion'), 'Ajouter une adresse'],
  'passkey-none': ['Aucune passkey', 'Elle évite les faux sites de connexion, et te fait entrer plus vite.', at('passkeys'), 'Ajouter une passkey'],
};
// The links sent before the parts existed (confirmation e-mail, provider, mandatory 2FA) open the right one
const LEGACY = [['2fa', '2fa'], ['email', 'connexion'], ['link', 'connexion']];

export default function Profile() {
  const { user } = useAuth();
  const [wanted, setPart] = useParam('partie');
  const [data, setData]         = useState(null);
  const [loading, setLoading]   = useState(true);
  const [imgError, setImgError] = useState(false);
  const [draft, setDraft]       = useState(null);
  const [safety, setSafety]     = useState(null);
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [params] = useSearchParams();
  const [mandatory] = useState(params.get('2fa') === 'required');
  const part = PARTS.some(([id]) => id === wanted) ? wanted : '';

  // Said once, then taken out of the address
  useEffect(() => {
    announceReturn(params);
    const volet = LEGACY.find(([k]) => params.get(k))?.[1], token = params.get('slack');
    if (volet || token) setPart(volet ? 'securite' : wanted, { volet: volet || params.get('volet'), '2fa': '', email: '', link: '', slack: '' });
    // Slack « Prendre »: the one-time link sent in Slack (utils/chatIntegrations.js)
    if (!token) return;
    api.post('/chat/slack/link', { token }).then(() => toast.success('Compte Slack relié : le bouton « Prendre » agit maintenant pour toi'))
      .catch(err => toast.error(err.response?.data?.error || 'Lien invalide ou expiré'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const loadSafety = useCallback(() => api.get('/profile/security').then(r => setSafety(Array.isArray(r.data?.items) ? r.data : false)).catch(() => setSafety(false)), []);
  const load = useCallback(() => api.get('/profile')
    .then(r => { setData(r.data); setDraft(null); setImgError(false); })
    .catch(() => toast.error('Erreur chargement du profil'))
    .finally(() => setLoading(false)), []);
  useEffect(() => { load(); loadSafety(); }, [load, loadSafety]);

  const saved = data && draftOf(data.profile), edited = draft || saved;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(saved);
  useLeaveGuard(dirty || !!recoveryCodes, { samePage: true, message: recoveryCodes ? 'Tes codes de secours ne seront plus affichés. Quitter sans les avoir sauvegardés ?' : undefined });

  const setVacation = async vacationMode => {
    try { await api.patch('/profile', { vacationMode }); setData(d => ({ ...d, profile: { ...d.profile, vacationMode } })); toast.success(vacationMode ? 'Mode vacances activé' : 'Mode vacances désactivé'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // ── Render ──────────────────────────────────────────────────────────────

  if (loading) return (
    <div className="flex h-full min-h-[400px] items-center justify-center">
      <Loader2 size={24} className="animate-spin text-primary-light" />
    </div>
  );
  if (!data) return <div className="p-6 text-red-400">Impossible de charger le profil.</div>;

  const { profile, stats } = data;
  const roleStyle = ROLE_STYLES[profile.role] || ROLE_STYLES.nouveau;
  const { bannerColor } = edited;
  const avatarUrl = !imgError ? getAvatar(profile) : null;

  const monthDiff = stats.thisMonth - stats.lastMonth;
  const monthDiffLabel = monthDiff === 0 ? '= vs mois dernier'
    : monthDiff > 0 ? `↑ +${monthDiff} vs mois dernier`
    : `↓ ${monthDiff} vs mois dernier`;
  const monthDiffColor = monthDiff > 0 ? 'text-emerald-400' : monthDiff < 0 ? 'text-red-400' : 'text-ink-4';

  return (
    <div className="p-6 space-y-5 max-w-4xl">

      <h1 className="sr-only">Profil et connexion</h1>
      <nav aria-label="Parties du profil" className="flex flex-wrap gap-0.5 bg-surface rounded-xl p-1 border border-overlay/6 w-fit max-w-full">
        {PARTS.map(([id, label]) => (
          <button key={id} type="button" aria-current={part === id ? 'page' : undefined} onClick={() => setPart(id, { volet: '', evenement: '' })}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${part === id ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>
            <span>{label}</span>{id === 'identite' && dirty && <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" title="Non enregistré" aria-label="Non enregistré" role="img" />}
          </button>
        ))}
      </nav>

      {/* Shown once, whatever the part open: the server only keeps their hashes */}
      {recoveryCodes && <div className="rounded-2xl border border-amber-500/30 bg-surface-card p-5"><RecoveryCodes codes={recoveryCodes} onDone={() => setRecoveryCodes(null)} /></div>}

      {part === '' && <>
      {/* ── Hero / Banner ───────────────────────────────────────────────── */}
      <div className="bg-surface-card border border-overlay/6 rounded-2xl overflow-hidden">
        {/* Banner */}
        <div className="h-28 relative"
          style={{ background: `linear-gradient(135deg, ${bannerColor}66 0%, ${bannerColor}22 100%)` }}>
          <div className="absolute inset-0 bg-linear-to-b from-transparent to-black/30" />
          {/* Refresh button */}
          <button type="button" onClick={() => { load(); loadSafety(); }} title="Actualiser"
            className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/20 text-white/60
                       hover:text-white hover:bg-black/40 transition-all">
            <RefreshCw size={13} />
          </button>
        </div>

        {/* Avatar + identity */}
        <div className="px-6 pb-5">
          <div className="relative flex items-end gap-4 -mt-8 mb-3">
            <div className="relative shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt=""
                  onError={() => setImgError(true)}
                  className="w-20 h-20 rounded-2xl ring-4 ring-base object-cover" />
              ) : (
                <div className="w-20 h-20 rounded-2xl ring-4 ring-base
                                bg-linear-to-br from-violet-500 to-indigo-600
                                flex items-center justify-center text-2xl font-bold text-white">
                  {profile.username?.[0]?.toUpperCase()}
                </div>
              )}
              {profile.vacationMode && (
                <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-lg bg-amber-500/90
                                border-2 border-base flex items-center justify-center"
                  title="Mode vacances actif">
                  <Palmtree size={11} className="text-white" />
                </div>
              )}
            </div>
            <div className="pb-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 translate="no" className="text-lg font-bold text-ink-1 truncate">{profile.username}</h2>
                <span className={`inline-flex items-center text-[10px] font-bold uppercase tracking-wide
                                 px-2 py-0.5 rounded-md border ${roleStyle.bg} ${roleStyle.text}`}>
                  {roleStyle.label}
                </span>
                {safety?.totp && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5
                                   rounded-md border text-emerald-300 bg-emerald-500/10 border-emerald-500/20">
                    <ShieldCheck size={9} /> 2FA
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-4 mt-0.5">
                {profile.bio ? <span translate="no">{profile.bio}</span> : <span className="italic">Aucune bio</span>}
              </p>
            </div>
          </div>
          <p className="text-[10px] text-ink-4">
            Membre depuis {profile.firstLogin ? fmtDay(profile.firstLogin, { year: 'numeric', month: 'long' }) : '—'}
          </p>
        </div>
      </div>

      {safety && <section aria-labelledby="etat-securite" className="space-y-2">
        <h2 id="etat-securite" className="text-sm font-semibold text-ink-1">Sécurité de mon compte</h2>
        <Waiting items={safety.items} words={SAFETY} calm="Ton compte est bien protégé." />
      </section>}

      {/* ── Stats ────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard icon={Ticket} value={stats.thisMonth}
          label="Tickets ce mois" sub={monthDiffLabel} subColor={monthDiffColor} />
        <StatCard icon={Star}
          value={stats.avgRating ? `${stats.avgRating} ★` : '—'}
          label="Note moyenne"
          sub={stats.ratingCount > 0 ? `sur ${stats.ratingCount} avis` : 'Aucun avis'} />
        <StatCard icon={Clock}
          value={fmtTime(stats.avgResponseSeconds)}
          label="Temps de réponse"
          sub={`${stats.allTimeClosed} tickets fermés`} />
        <StatCard icon={Trophy}
          value={stats.rank ? `#${stats.rank}` : '—'}
          label="Classement"
          sub={stats.totalStaff > 0 ? `sur ${stats.totalStaff} membres` : ''} />
      </div>

      {/* v21.2: the calendar, the last tickets and the totals are on « Mon activité » (v21.0) */}
      <p className="text-sm"><Link to="/activite" className="inline-flex items-center gap-1.5 text-primary-light hover:underline">Ouvrir « Mon activité » <ArrowRight size={13} aria-hidden="true" /></Link></p>
      </>}

      {part === 'identite' && <>
        <Section title="Ma carte"><Identity value={edited} dirty={dirty} name={profile.username} avatar={avatarUrl} onChange={setDraft} onSaved={load} /></Section>
        {/* E-mail signature in this space (v5.0) */}
        <Section title="Signature des e-mails"><EmailSignature /></Section>
      </>}

      {part === 'securite' && <Security safety={safety} mandatory={mandatory} onCodes={setRecoveryCodes} reload={loadSafety} />}

      {part === 'notifications' && <NotificationSettings />}

      {part === 'affichage' && <>
        <Section title="Langue du dashboard"><LanguageToggle variant="select" /></Section>
        <Section title="Affichage">
          <InterfacePrefs />
          <button type="button" onClick={() => window.dispatchEvent(new Event('tour:start'))} className="mt-3 text-xs font-medium text-primary-light hover:underline">Revoir la visite guidée</button>
        </Section>
        {offlineAllowed(user) && <Section title="Lecture hors ligne"><OfflinePrefs user={user} /></Section>}
      </>}

      {part === 'absences' && <>
        <Section title="Mode vacances">
          <div className="flex items-start gap-3">
            <Switch checked={!!profile.vacationMode} onChange={setVacation} aria-label="Mode vacances" />
            <p className="min-w-0 text-xs text-ink-3">Tant qu'il est actif, l'équipe voit que tu es absent. Pour une période précise, planifie-la plutôt ci-dessous : il s'active et se retire tout seul.</p>
          </div>
        </Section>
        <Section title="Mes absences"><Absences /></Section>
      </>}
    </div>
  );
}
