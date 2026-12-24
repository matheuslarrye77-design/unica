import { TooltipProvider } from '@/components/ui/tooltip';
import { useEffect, useState, type FC, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ThemeProvider } from './components/ThemeProvider';
import { FocusModeProvider } from './contexts/FocusModeContext';
import { ScrollToTop } from './components/ScrollToTop';
import { FloatingHelpButton } from './components/FloatingHelpButton';
import { NotificationHost } from './components/NotificationHost';
import { InstitutionProvider } from './components/InstitutionProvider';
import { AppFrame } from './components/Sidebar';
import { Dashboard } from './pages/Dashboard';
import { CalendarScreen } from './pages/CalendarScreen';
import { SettingsPage } from './pages/SettingsPage';
import { CompanyAnnouncementsPage } from './pages/CompanyAnnouncementsPage';
import { JournalArticlePage } from './pages/JournalArticlePage';
import { KudosFeedPage } from './pages/KudosFeedPage';
import { EmployeeDirectoryPage } from './pages/EmployeeDirectoryPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { HelpDeskPage } from './pages/HelpDeskPage';
import { TimeOffPage } from './pages/TimeOffPage';
import { FeedbacksPage } from './pages/FeedbacksPage';
import { FeedbacksChatPage } from './pages/FeedbacksChatPage';
import { LoginPage } from './pages/LoginPage';
import { FirstAccessPage } from './pages/FirstAccessPage';
import { PostPage } from './pages/PostPage';
import { ProfilePage } from './pages/ProfilePage';
import { LOGIN_REQUIRED } from './lib/loginGate';
import { restoreProfilePhoto } from './lib/appearance';
import { getSessionUser, restoreSession, actor } from './lib/session';
import { loadFeed } from './lib/feed';
import { markFirstAccessDone, useInstitution } from './lib/institution';
import { readRememberedFirstAccess, rememberFirstAccess } from './lib/firstAccessMemory';
import { readPasswordToken } from './lib/passwordMemory';

const RequireSession: FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<'loading' | 'in' | 'out'>(LOGIN_REQUIRED ? 'loading' : 'in');
  useEffect(() => {
    if (!LOGIN_REQUIRED) return;
    if (getSessionUser()) {
      setState('in');
      void loadFeed().catch(() => undefined);
    }
    void restoreSession().then((user) => {
      setState(user ? 'in' : 'out');
      if (user) {
        void loadFeed().catch(() => undefined);
        void restoreProfilePhoto(user.id);
      }
    });
  }, []);
  if (state === 'loading') return null;
  if (state === 'out') return <Navigate to="/login" replace />;
  return children;
};

const FirstAccessGate: FC<{ children: ReactNode }> = ({ children }) => {
  const institution = useInstitution();
  const user = actor();
  const [remote, setRemote] = useState<'loading' | 'needed' | 'done'>(LOGIN_REQUIRED ? 'loading' : 'done');
  useEffect(() => {
    if (!LOGIN_REQUIRED) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      if (alive) setRemote(readRememberedFirstAccess(user.id, user.email) || readPasswordToken(user.email) ? 'done' : 'needed');
    }, 2500);
    void fetch('/api/first-access', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) return readRememberedFirstAccess(user.id, user.email) || readPasswordToken(user.email) ? 'done' as const : 'needed' as const;
        const data = await response.json() as { needed?: boolean; birthDate?: string };
        if (!data.needed) {
          markFirstAccessDone(user.id, data.birthDate ?? '');
          rememberFirstAccess(user.id, data.birthDate ?? '', user.email);
          return 'done' as const;
        }
        return readRememberedFirstAccess(user.id, user.email) || readPasswordToken(user.email) ? 'done' as const : 'needed' as const;
      })
      .catch(() => (readRememberedFirstAccess(user.id, user.email) || readPasswordToken(user.email) ? 'done' as const : 'needed' as const))
      .then((state) => {
        window.clearTimeout(timer);
        if (alive) setRemote(state);
      });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [user.id, user.email]);
  if (!LOGIN_REQUIRED) return children;
  const person = institution.people[user.id];
  const remembered = readRememberedFirstAccess(user.id, user.email) || readPasswordToken(user.email);
  if (remembered || person?.onboarded || person?.birthDate || remote === 'done') {
    if (remembered && !person?.onboarded && !person?.birthDate) markFirstAccessDone(user.id, remembered === 'done' ? '' : remembered);
    return children;
  }
  if (remote === 'needed') return <FirstAccessPage />;
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif', color: '#1a1626', background: '#fff' }}>
      Abrindo...
    </div>
  );
};

const AppRoutes: FC = () => {

  return (
    <Routes>
      <Route
        path="/"
        element={
          <Dashboard />
        }
      />
      <Route path="/for-you" element={<Navigate to="/" replace />} />
      <Route path="/announcements/:id" element={<JournalArticlePage />} />
      <Route
        path="/announcements"
        element={
          <CompanyAnnouncementsPage />
        }
      />
      <Route
        path="/kudos"
        element={
          <KudosFeedPage />
        }
      />
      <Route
        path="/employees"
        element={
          <EmployeeDirectoryPage />
        }
      />
      <Route path="/calendar" element={<CalendarScreen />} />
      <Route
        path="/projects"
        element={
          <ProjectsPage />
        }
      />
      <Route
        path="/analytics"
        element={
          <AnalyticsPage />
        }
      />
      <Route
        path="/resources"
        element={
          <ResourcesPage />
        }
      />
      <Route
        path="/help-desk"
        element={
          <HelpDeskPage />
        }
      />
      <Route
        path="/time-off"
        element={
          <TimeOffPage />
        }
      />
      <Route
        path="/configuracoes"
        element={
          <SettingsPage />
        }
      />
      <Route path="/feedbacks" element={<FeedbacksChatPage />} />
      <Route path="/sugestoes" element={<FeedbacksPage />} />
      <Route path="/gestao/feedbacks" element={<Navigate to="/sugestoes" replace />} />
      <Route path="/gestao/configuracoes" element={<Navigate to="/configuracoes" replace />} />
      <Route path="/perfil" element={<ProfilePage />} />
      <Route path="/publicacao/:id" element={<PostPage />} />
    </Routes>
  );
};

const App: FC = () => {
  return (
    <ThemeProvider defaultTheme="light" storageKey="unica-ui-theme">
      <FocusModeProvider>
        <TooltipProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/*" element={
              <RequireSession>
              <InstitutionProvider>
              <FirstAccessGate>
              <AppFrame>
                <ScrollToTop />
                <AppRoutes />
                <FloatingHelpButton />
                <NotificationHost />
                <Toaster />
              </AppFrame>
              </FirstAccessGate>
              </InstitutionProvider>
              </RequireSession>
                } />
              </Routes>
            </BrowserRouter>
        </TooltipProvider>
      </FocusModeProvider>
    </ThemeProvider>
  );
};

export default App;
