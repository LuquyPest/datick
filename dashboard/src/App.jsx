import React, { createContext, useContext, useEffect, useState, lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import api from './api';
import Sidebar from './components/Sidebar';
import SkipLink from './components/SkipLink';
import CallPopup from './components/CallPopup';
import { TestSpaceBanner } from './components/TestSpace';
import GuidedTour from './components/GuidedTour';
import IdleWatcher from './components/IdleWatcher';
import ErrorBoundary from './components/ErrorBoundary';
import { clearAllDrafts } from './hooks/useDraft';
import { checkOffline, eraseOffline } from './utils/offlineTickets';
import TicketTabs from './components/TicketTabs';
import PlayBar from './components/PlayBar';
import { SSEProvider } from './context/SSEContext';
import { NotificationProvider } from './context/NotificationContext';
import { ThemeProvider } from './context/ThemeContext';
import { adoptAccountSkin } from './ui/skin';
import { adoptAccountDisplay, useDisplayPrefs } from './utils/displayPrefs';
import { adoptAccountLang } from './i18n';
import WhatsNew, { useWhatsNew } from './components/WhatsNew';
import { tabPage } from './settings/registry';

const InstanceApp = lazy(() => import('./pages/instance/InstanceApp'));
const SettingsHub = lazy(() => import('./pages/SettingsHub'));
const RulePage = lazy(() => import('./pages/RulePage'));
const ObjectivePage = lazy(() => import('./pages/ObjectivePage'));
const ScheduledReportPage = lazy(() => import('./pages/ScheduledReportPage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const FormPage    = lazy(() => import('./pages/FormPage'));
const PanelPage   = lazy(() => import('./pages/PanelPage'));
const GradePage   = lazy(() => import('./pages/GradePage'));
const PersonPage  = lazy(() => import('./pages/PersonPage'));
const RolePage    = lazy(() => import('./pages/RolePage'));
const ServicePage = lazy(() => import('./pages/ServicePage'));
const Login       = lazy(() => import('./pages/Login'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Invitation = lazy(() => import('./pages/Invitation'));
const Approval = lazy(() => import('./pages/Approval'));
const Signature = lazy(() => import('./pages/Signature'));
const KnowledgeBase = lazy(() => import('./pages/KnowledgeBase'));
const Solution = lazy(() => import('./pages/Solution'));
const SecretLink = lazy(() => import('./pages/SecretLink'));
const Survey = lazy(() => import('./pages/Survey'));
const Installation = lazy(() => import('./pages/Installation'));
const Pending     = lazy(() => import('./pages/Pending'));
const GuildSelect = lazy(() => import('./pages/GuildSelect'));
const Dashboard   = lazy(() => import('./pages/Dashboard'));
const Tickets     = lazy(() => import('./pages/Tickets'));
const TicketWorkspace = lazy(() => import('./pages/TicketWorkspace'));
const Staff       = lazy(() => import('./pages/Staff'));
const Transcripts = lazy(() => import('./pages/Transcripts'));
const Patchnotes  = lazy(() => import('./pages/Patchnotes'));
const Audit       = lazy(() => import('./pages/Audit'));
const Kanban      = lazy(() => import('./pages/Kanban'));
const Faq         = lazy(() => import('./pages/Faq'));
const Queue       = lazy(() => import('./pages/Queue'));
const TotpVerify  = lazy(() => import('./pages/TotpVerify'));
const Analytics   = lazy(() => import('./pages/Analytics'));
const NotFound    = lazy(() => import('./pages/NotFound'));
const Search      = lazy(() => import('./pages/Search'));
const Messages    = lazy(() => import('./pages/Messages'));
const OutgoingMessage = lazy(() => import('./pages/OutgoingMessage'));
const Newsletter  = lazy(() => import('./pages/Newsletter'));
const LoginLogs   = lazy(() => import('./pages/LoginLogs'));
const MemberPortal = lazy(() => import('./pages/MemberPortal'));
const Activity    = lazy(() => import('./pages/Activity'));
const EcoWatch    = lazy(() => import('./pages/EcoWatch'));
const Incidents   = lazy(() => import('./pages/Incidents'));
const Notifications = lazy(() => import('./pages/Notifications'));
const ApiDocs     = lazy(() => import('./pages/ApiDocs'));
const Templates   = lazy(() => import('./pages/Templates'));
const TemplatePage = lazy(() => import('./pages/TemplatePage'));
const Procedures  = lazy(() => import('./pages/Procedures'));
const ProcedurePage = lazy(() => import('./pages/ProcedurePage'));
const FieldPage   = lazy(() => import('./pages/FieldPage'));
const TagPage   = lazy(() => import('./pages/TagPage'));
const ObjectTypePage = lazy(() => import('./pages/ObjectTypePage'));
const ApiKeyPage   = lazy(() => import('./pages/ApiKeyPage'));
const RecurringPage = lazy(() => import('./pages/RecurringPage'));
const TaskTemplatePage = lazy(() => import('./pages/TaskTemplatePage'));
const Profiles    = lazy(() => import('./pages/Profiles'));
const Clients = lazy(() => import('./pages/Clients'));
const Organizations = lazy(() => import('./pages/Organizations'));
const Planning    = lazy(() => import('./pages/Planning'));
const Tasks    = lazy(() => import('./pages/Tasks'));
const Contracts    = lazy(() => import('./pages/contracts/Contracts'));
const NewPrivacyRequest = lazy(() => import('./pages/privacy/NewRequest'));
const PrivacyRequest = lazy(() => import('./pages/privacy/RequestPage'));
const NewContract    = lazy(() => import('./pages/contracts/NewContract'));
const ContractPage    = lazy(() => import('./pages/contracts/ContractPage'));
const Inbox       = lazy(() => import('./pages/Inbox'));
const AllSpaces   = lazy(() => import('./pages/AllSpaces'));
const Costs       = lazy(() => import('./pages/Costs'));
const Satisfaction = lazy(() => import('./pages/Satisfaction'));
const Problems    = lazy(() => import('./pages/Problems'));
const Services    = lazy(() => import('./pages/Services'));
const Assets      = lazy(() => import('./pages/Assets'));
const Chats       = lazy(() => import('./pages/Chats'));
const Calls       = lazy(() => import('./pages/Calls'));
const Objects     = lazy(() => import('./pages/Objects'));
const Releases    = lazy(() => import('./pages/Releases'));
const Cab         = lazy(() => import('./pages/Cab'));
const Changes     = lazy(() => import('./pages/Changes'));
const Boards      = lazy(() => import('./pages/Boards'));
const FollowTicket = lazy(() => import('./pages/FollowTicket'));
const PublicForm  = lazy(() => import('./pages/PublicForm'));
const GuestView   = lazy(() => import('./pages/GuestView'));
const Privacy     = lazy(() => import('./pages/Privacy'));
const DemoStart   = lazy(() => import('./pages/DemoStart'));
const Noc         = lazy(() => import('./pages/Noc'));

function PageLoader() {
  return (
    <div className="flex h-full min-h-[200px] items-center justify-center p-12">
      <div className="animate-spin w-7 h-7 border-2 border-primary/40 border-t-primary rounded-full" />
    </div>
  );
}

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return (
    <div className="flex h-screen items-center justify-center bg-base">
      <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" />
    </div>
  );

  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;

  // User came through OAuth but has 2FA enabled — must verify before accessing dashboard
  if (user.needsTotp && location.pathname !== '/totp-verify') {
    return <Navigate to="/totp-verify" replace />;
  }

  if (!user.needsTotp) {
    // No guild selected yet (multiple guilds, needs to pick one)
    if (!user.guildId && location.pathname !== '/select-guild' && location.pathname !== '/pending') {
      return <Navigate to="/select-guild" replace />;
    }

    // Guild selected but user is pending approval
    if (user.role === 'nouveau' && location.pathname !== '/pending') {
      return <Navigate to="/pending" replace />;
    }
  }

  return children;
}

// v10: the settings pages moved to Réglages (pages/SettingsHub.jsx); the old addresses lead there,
// with their query (?tab=… for the former Settings tabs, ?link=… back from a provider)
function LegacySettings({ to = null }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  let target = to;
  if (!target) {
    const tab = params.get('tab');
    target = tabPage(tab);
    params.delete('tab');
  }
  const qs = params.toString();
  return <Navigate to={`/reglages/${target}${qs ? `?${qs}` : ''}${location.hash || ''}`} replace />;
}

function RequireRole({ role, perm, children }) {
  const { user } = useAuth();
  if (user?.role === 'fondateur') return children;
  if (perm && user?.permissions?.includes(perm)) return children;
  const roles = Array.isArray(role) ? role : [role];
  if (!roles.includes(user?.role)) return <Navigate to="/" replace />;
  return children;
}

// Discord features (panels, roles, server health, newsletter): only for a space linked to a
// Discord server; otherwise a short explanation instead of a page that cannot work
function RequireDiscord({ children }) {
  const { user } = useAuth();
  if (user?.discord !== false) return children;
  return (
    <div className="p-6 max-w-xl">
      <h1 className="text-lg font-bold text-ink-1">Fonction Discord</h1>
      <p className="text-sm text-ink-3 mt-2">Cet espace n'est relié à aucun serveur Discord. Le propriétaire de l'instance peut le relier depuis Instance → Espaces.</p>
    </div>
  );
}

export default function App() {
  const [user,        setUser]        = useState(null);
  const [loading,     setLoading]     = useState(true);
  // v12 (ROADMAP 3.6): the whole interface renders again when the display preferences change (dates…)
  useDisplayPrefs();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    api.get('/auth/me')
      .then(r => {
        setUser(r.data);
        checkOffline(r.data); // v15.0
        // Language chosen on another browser of the account
        api.get('/profile/language').then(l => adoptAccountLang(l.data.lang)).catch(() => {});
        api.get('/profile/prefs').then(p => { adoptAccountSkin(p.data.uiSkin); adoptAccountDisplay(p.data.display); }).catch(() => {});
      })
      .catch(err => { if (err.response?.status === 401) eraseOffline(); }) // no network: the kept tickets stay
      .finally(() => setLoading(false));
  }, []);

  // Founders see what changed since their last visit
  const whatsNew = useWhatsNew(user?.role === 'fondateur' && !!user?.guildId);

  const logout = async () => {
    clearAllDrafts();
    await eraseOffline();
    const { data } = await api.post('/auth/logout').catch(() => ({ data: {} }));
    // SAML single logout (v8): out of the identity provider too
    if (data?.redirect) { window.location.href = data.redirect; return; }
    setUser(null);
  };

  const selectGuild = async (guildId) => {
    await api.post('/auth/select-guild', { guildId });
    // Full reload — clears all guild-specific cached state
    window.location.href = '/';
  };

  return (
    <ThemeProvider>
    <AuthCtx.Provider value={{ user, setUser, loading, logout, selectGuild, sidebarOpen, setSidebarOpen, whatsNew }}>
      <SSEProvider>
        <NotificationProvider>
          <Routes>
            <Route path="/instance/*" element={
              <Suspense fallback={<PageLoader />}>
                <ErrorBoundary><InstanceApp /></ErrorBoundary>
              </Suspense>
            } />
            {/* Member web space: own tickets, outside the staff dashboard */}
            {[['/espace'], ['/espace/tickets', 'tickets'], ['/espace/nouveau', 'nouveau'], ['/espace/aide', 'aide'], ['/espace/organisation', 'organisation'], ['/espace/mes-donnees', 'mes-donnees'], ['/espace/connexion', 'connexion'], ['/espace/:guildId/:ticketId']].map(([p, page]) => (
              <Route key={p} path={p} element={
                <Suspense fallback={<PageLoader />}>
                  <ErrorBoundary><MemberPortal page={page} /></ErrorBoundary>
                </Suspense>
              } />
            ))}
            {/* Temporary guest access (read-only, token in the link's fragment) */}
            <Route path="/demo" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><DemoStart /></ErrorBoundary></Suspense>} />
            <Route path="/confidentialite" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><Privacy /></ErrorBoundary></Suspense>} />
            <Route path="/invite" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><GuestView /></ErrorBoundary></Suspense>} />
            <Route path="/login" element={
              <Suspense fallback={<PageLoader />}>
                <ErrorBoundary><Login /></ErrorBoundary>
              </Suspense>
            } />
            <Route path="/installation" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><Installation /></ErrorBoundary></Suspense>} />
            <Route path="/reset-password" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><ResetPassword /></ErrorBoundary></Suspense>} />
            <Route path="/invitation" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><Invitation /></ErrorBoundary></Suspense>} />
            <Route path="/validation" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><Approval /></ErrorBoundary></Suspense>} />
            <Route path="/signature" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><Signature /></ErrorBoundary></Suspense>} />
            <Route path="/solution" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><Solution /></ErrorBoundary></Suspense>} />
            <Route path="/secret" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><SecretLink /></ErrorBoundary></Suspense>} />
            <Route path="/enquete" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><Survey /></ErrorBoundary></Suspense>} />
            <Route path="/suivi/:guildId/:ticketId" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><FollowTicket /></ErrorBoundary></Suspense>} />
            <Route path="/formulaire/:guildId/:address" element={<Suspense fallback={<PageLoader />}><ErrorBoundary><PublicForm /></ErrorBoundary></Suspense>} />
            {['/aide/:guildId', '/aide/:guildId/:articleId'].map(p => (
              <Route key={p} path={p} element={<Suspense fallback={<PageLoader />}><ErrorBoundary><KnowledgeBase /></ErrorBoundary></Suspense>} />
            ))}
            <Route path="/totp-verify" element={
              <RequireAuth>
                <Suspense fallback={<PageLoader />}>
                  <ErrorBoundary><TotpVerify /></ErrorBoundary>
                </Suspense>
              </RequireAuth>
            } />
            <Route path="/pending" element={
              <RequireAuth>
                <Suspense fallback={<PageLoader />}>
                  <ErrorBoundary><Pending /></ErrorBoundary>
                </Suspense>
              </RequireAuth>
            } />
            {/* v12 (ROADMAP 3.7): the wall screen, without the menu */}
            <Route path="/noc" element={
              <RequireAuth>
                <RequireRole role={['support', 'fondateur']}>
                  <Suspense fallback={<PageLoader />}>
                    <ErrorBoundary><Noc /></ErrorBoundary>
                  </Suspense>
                </RequireRole>
              </RequireAuth>
            } />
            <Route path="/select-guild" element={
              <RequireAuth>
                <Suspense fallback={<PageLoader />}>
                  <ErrorBoundary><GuildSelect /></ErrorBoundary>
                </Suspense>
              </RequireAuth>
            } />
            <Route path="/*" element={
              <RequireAuth>
                <div className="flex h-screen bg-base text-ink-1 overflow-hidden">
                  <SkipLink />
                  <Sidebar />
                  <GuidedTour />
                  <IdleWatcher />
                  {sidebarOpen && (
                    <div
                      className="fixed inset-0 bg-black/60 z-30 lg:hidden"
                      onClick={() => setSidebarOpen(false)}
                    />
                  )}
                  <main id="contenu" tabIndex={-1} className="flex-1 overflow-y-auto min-w-0 pt-10 lg:pt-0 focus:outline-hidden has-[[data-fill-screen]]:flex has-[[data-fill-screen]]:flex-col">
                    {user?.demo && (
                      <div role="status" className="mx-4 sm:mx-6 mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/8 px-4 py-2.5 text-xs text-ink-1">
                        <strong>Mode démonstration</strong>
                        <span className="text-ink-2">Données fictives, partagées avec les autres visiteurs et remises à zéro chaque nuit. Les actions vers Discord et vers l'extérieur ne sont pas réalisées.</span>
                        <button onClick={async () => { await logout(); window.location.href = '/login'; }} className="ml-auto underline text-ink-3 hover:text-ink-1">Quitter la démo</button>
                      </div>
                    )}
                    <TestSpaceBanner />
                    <CallPopup />
                    {whatsNew.unseen.length > 0 && <WhatsNew {...whatsNew} />}
                    <Suspense fallback={<PageLoader />}>
                      <Routes>
                        <Route index element={<ErrorBoundary><Dashboard /></ErrorBoundary>} />
                        <Route path="tickets"    element={<ErrorBoundary><Tickets /></ErrorBoundary>} />
                        {/* v12.2: fits the screen; below lg it keeps 80 % of it when something sits above (the « Nouveautés » banner): the page scrolls instead of crushing the ticket */}
                        <Route path="tickets/:id" element={<ErrorBoundary><div data-fill-screen className="flex flex-col flex-1 min-h-[80dvh] lg:min-h-0 min-w-0"><TicketTabs /><PlayBar /><TicketWorkspace /></div></ErrorBoundary>} />
                        <Route path="staff"      element={<ErrorBoundary><Staff /></ErrorBoundary>} />
                        <Route path="blacklist" element={<LegacySettings to="blacklist" />} />
                        <Route path="transcripts" element={
                          <RequireRole role="fondateur" perm="view_transcripts"><ErrorBoundary><Transcripts /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="settings" element={<LegacySettings />} />
                        <Route path="equipe" element={<LegacySettings to="equipe" />} />
                        <Route path="queue"      element={<ErrorBoundary><Queue /></ErrorBoundary>} />
                        <Route path="activite"   element={<ErrorBoundary><Activity /></ErrorBoundary>} />
                        <Route path="acces-invites" element={<LegacySettings to="invites" />} />
                        <Route path="sante" element={<LegacySettings to="sante" />} />
                        <Route path="clients" element={<ErrorBoundary><Clients /></ErrorBoundary>} />
                        <Route path="profils" element={<ErrorBoundary><Profiles /></ErrorBoundary>} />
                        <Route path="profils/:memberId" element={<ErrorBoundary><Profiles /></ErrorBoundary>} />
                        <Route path="organisations" element={<ErrorBoundary><Organizations /></ErrorBoundary>} />
                        <Route path="organisations/:id" element={<ErrorBoundary><Organizations /></ErrorBoundary>} />
                        <Route path="planning/*" element={<ErrorBoundary><Planning /></ErrorBoundary>} />
                        <Route path="taches" element={<ErrorBoundary><Tasks /></ErrorBoundary>} />
                        <Route path="contrats" element={<ErrorBoundary><Contracts /></ErrorBoundary>} />
                        <Route path="contrats/nouveau" element={<ErrorBoundary><NewContract /></ErrorBoundary>} />
                        <Route path="contrats/:contractId" element={<ErrorBoundary><ContractPage /></ErrorBoundary>} />
                        <Route path="boite" element={<ErrorBoundary><Inbox /></ErrorBoundary>} />
                        <Route path="tous-mes-espaces" element={<ErrorBoundary><AllSpaces /></ErrorBoundary>} />
                        <Route path="satisfaction/*" element={<ErrorBoundary><Satisfaction /></ErrorBoundary>} />
                        <Route path="couts/*" element={<ErrorBoundary><Costs /></ErrorBoundary>} />
                        <Route path="services" element={<ErrorBoundary><Services /></ErrorBoundary>} />
                        <Route path="problemes" element={<ErrorBoundary><Problems /></ErrorBoundary>} />
                        <Route path="problemes/:id" element={<ErrorBoundary><Problems /></ErrorBoundary>} />
                        <Route path="comite" element={<ErrorBoundary><Cab /></ErrorBoundary>} />
                        <Route path="comite/:id" element={<ErrorBoundary><Cab /></ErrorBoundary>} />
                        <Route path="mises-en-production" element={<ErrorBoundary><Releases /></ErrorBoundary>} />
                        <Route path="mises-en-production/:id" element={<ErrorBoundary><Releases /></ErrorBoundary>} />
                        <Route path="parc" element={<ErrorBoundary><Assets /></ErrorBoundary>} />
                        <Route path="parc/:id" element={<ErrorBoundary><Assets /></ErrorBoundary>} />
                        <Route path="chats" element={<ErrorBoundary><Chats /></ErrorBoundary>} />
                        <Route path="appels" element={<ErrorBoundary><Calls /></ErrorBoundary>} />
                        <Route path="appels/:id" element={<ErrorBoundary><Calls /></ErrorBoundary>} />
                        <Route path="objets" element={<ErrorBoundary><Objects /></ErrorBoundary>} />
                        <Route path="objets/:id" element={<ErrorBoundary><Objects /></ErrorBoundary>} />
                        <Route path="changements" element={<ErrorBoundary><Changes /></ErrorBoundary>} />
                        <Route path="tableaux/*" element={<ErrorBoundary><Boards /></ErrorBoundary>} />
                        <Route path="changements/:id" element={<ErrorBoundary><Changes /></ErrorBoundary>} />
                        <Route path="modeles" element={<RequireRole role="fondateur" perm="reply_ticket"><ErrorBoundary><Templates /></ErrorBoundary></RequireRole>} />
                        <Route path="modeles/:templateId" element={<RequireRole role="fondateur" perm="reply_ticket"><ErrorBoundary><TemplatePage /></ErrorBoundary></RequireRole>} />
                        <Route path="procedures" element={<RequireRole role="fondateur" perm="manage_settings"><ErrorBoundary><Procedures /></ErrorBoundary></RequireRole>} />
                        <Route path="procedures/:procedureId" element={<RequireRole role="fondateur" perm="manage_settings"><ErrorBoundary><ProcedurePage /></ErrorBoundary></RequireRole>} />
                        <Route path="notifications" element={<ErrorBoundary><Notifications /></ErrorBoundary>} />
                        <Route path="incidents"  element={<RequireRole role="fondateur" perm="manage_settings"><ErrorBoundary><Incidents /></ErrorBoundary></RequireRole>} />
                        <Route path="incidents/:id" element={<ErrorBoundary><Incidents /></ErrorBoundary>} />
                        <Route path="veille-ovh" element={<RequireDiscord><ErrorBoundary><EcoWatch /></ErrorBoundary></RequireDiscord>} />
                        <Route path="fields" element={<LegacySettings to="champs" />} />
                        <Route path="members" element={<LegacySettings to="membres" />} />
                        <Route path="faq/*"      element={
                          <RequireRole role={['support','fondateur']}><ErrorBoundary><Faq /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="tags" element={<LegacySettings to="tags" />} />
                        <Route path="grades" element={<LegacySettings to="grades" />} />
                        <Route path="roles" element={<LegacySettings to="roles" />} />
                        <Route path="audit"      element={
                          <RequireRole role="fondateur" perm="view_audit"><ErrorBoundary><Audit /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="kanban"     element={<ErrorBoundary><Kanban /></ErrorBoundary>} />
                        <Route path="profile" element={<LegacySettings to="profil" />} />
                        <Route path="reglages" element={<ErrorBoundary><SettingsHub /></ErrorBoundary>} />
                        <Route path="reglages/regles/:ruleId" element={
                          <RequireRole role="fondateur" perm="manage_rules"><ErrorBoundary><RulePage /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="reglages/objectifs-sla/:objectiveId" element={<RequireRole role="fondateur"><ErrorBoundary><ObjectivePage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/messages-envoyes/:messageId" element={<RequireRole role="fondateur"><ErrorBoundary><OutgoingMessage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/horaires/:calendarId" element={<RequireRole role="fondateur"><ErrorBoundary><CalendarPage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/equipe/:userId" element={<RequireRole role="fondateur" perm="manage_users"><ErrorBoundary><PersonPage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/roles/:roleId" element={<RequireRole role="fondateur"><ErrorBoundary><RolePage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/grades/:gradeId" element={<RequireRole role="fondateur" perm="manage_grades"><ErrorBoundary><GradePage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/formulaires/:formId" element={<RequireRole role="fondateur"><ErrorBoundary><FormPage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/champs/:fieldId" element={<RequireRole role="fondateur" perm="manage_settings"><ErrorBoundary><FieldPage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/tags/:tagId" element={<RequireRole role="fondateur"><ErrorBoundary><TagPage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/objets/:typeId" element={<RequireRole role="fondateur" perm="manage_settings"><ErrorBoundary><ObjectTypePage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/donnees-personnelles/demandes/nouvelle" element={<RequireRole role="fondateur"><ErrorBoundary><NewPrivacyRequest /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/donnees-personnelles/demandes/:requestId" element={<RequireRole role="fondateur"><ErrorBoundary><PrivacyRequest /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/api/:keyId" element={<RequireRole role="fondateur"><ErrorBoundary><ApiKeyPage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/recurrents/:recurringId" element={<RequireRole role="fondateur" perm="manage_settings"><ErrorBoundary><RecurringPage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/modeles-taches/:templateId" element={<RequireRole role="fondateur" perm="manage_settings"><ErrorBoundary><TaskTemplatePage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/catalogue/:serviceId" element={<RequireRole role="fondateur" perm="manage_settings"><ErrorBoundary><ServicePage /></ErrorBoundary></RequireRole>} />
                        <Route path="reglages/panels/:panelId" element={<RequireRole role="fondateur"><RequireDiscord><ErrorBoundary><PanelPage /></ErrorBoundary></RequireDiscord></RequireRole>} />
                        <Route path="reglages/:pageId" element={<ErrorBoundary><SettingsHub /></ErrorBoundary>} />
                        <Route path="analytics"  element={
                          <RequireRole role={['support','fondateur']}><ErrorBoundary><Analytics /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="analytics/programmes/:reportId" element={<RequireRole role={['support','fondateur']} perm="view_audit"><ErrorBoundary><ScheduledReportPage /></ErrorBoundary></RequireRole>} />
                        <Route path="search"     element={<ErrorBoundary><Search /></ErrorBoundary>} />
                        <Route path="messages"   element={
                          <RequireRole role="fondateur" perm="reply_ticket"><ErrorBoundary><Messages /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="patchnotes" element={
                          <RequireRole role="fondateur"><ErrorBoundary><Patchnotes /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="docs-api" element={
                          <RequireRole role="fondateur"><ErrorBoundary><ApiDocs /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="api-keys" element={<LegacySettings to="api" />} />
                        <Route path="newsletter" element={
                          <RequireRole role="fondateur"><RequireDiscord><ErrorBoundary><Newsletter /></ErrorBoundary></RequireDiscord></RequireRole>
                        } />
                        <Route path="newsletter/:id" element={
                          <RequireRole role="fondateur"><RequireDiscord><ErrorBoundary><Newsletter /></ErrorBoundary></RequireDiscord></RequireRole>
                        } />
                        <Route path="newsletter/:id/modifier" element={
                          <RequireRole role="fondateur"><RequireDiscord><ErrorBoundary><Newsletter /></ErrorBoundary></RequireDiscord></RequireRole>
                        } />
                        <Route path="login-logs" element={
                          <RequireRole role={['support','fondateur']}><ErrorBoundary><LoginLogs /></ErrorBoundary></RequireRole>
                        } />
                        <Route path="panels" element={<LegacySettings to="panels" />} />
                        <Route path="forms" element={<LegacySettings to="formulaires" />} />
                        <Route path="*" element={<ErrorBoundary><NotFound /></ErrorBoundary>} />
                      </Routes>
                    </Suspense>
                  </main>
                </div>
              </RequireAuth>
            } />
          </Routes>
        </NotificationProvider>
      </SSEProvider>
    </AuthCtx.Provider>
    </ThemeProvider>
  );
}
