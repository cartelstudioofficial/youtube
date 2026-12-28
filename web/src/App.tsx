import { useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { AmbientBackground } from './components/AmbientBackground';
import { BootSequence } from './components/BootSequence';
import { useAuth } from './context/AuthContext';
import { Home } from './pages/Home';
import { Browse } from './pages/Browse';
import { GameDetail } from './pages/GameDetail';
import { Player } from './pages/Player';
import { BigScreen } from './pages/BigScreen';
import { Controller } from './pages/Controller';
import { Console } from './pages/Console';
import { Remote } from './pages/Remote';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Account } from './pages/Account';
import { DeveloperLayout } from './pages/DeveloperLayout';
import { DeveloperDashboard } from './pages/DeveloperDashboard';
import { DeveloperSubmissions } from './pages/DeveloperSubmissions';
import { DeveloperSubmissionDetail } from './pages/DeveloperSubmissionDetail';
import { DeveloperNewSubmission } from './pages/DeveloperNewSubmission';
import { DeveloperGames } from './pages/DeveloperGames';
import { DeveloperDocs } from './pages/DeveloperDocs';
import { DeveloperApply } from './pages/DeveloperApply';
import { AdminLayout } from './pages/AdminLayout';
import { AdminOverview } from './pages/AdminOverview';
import { AdminSubmissions } from './pages/AdminSubmissions';
import { AdminSubmissionDetail } from './pages/AdminSubmissionDetail';
import { AdminGames } from './pages/AdminGames';
import { AdminNewGame } from './pages/AdminNewGame';
import { AdminDevelopers } from './pages/AdminDevelopers';
import { AdminCategories } from './pages/AdminCategories';
import { AdminReports } from './pages/AdminReports';
import { AdminSettings } from './pages/AdminSettings';
import { NotFound } from './pages/NotFound';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

function BootGate() {
  const { ready } = useAuth();
  const [show, setShow] = useState(true);
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setMinElapsed(true), 700);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (ready && minElapsed) {
      // let the exit animation play; BootSequence will call onDone
    }
  }, [ready, minElapsed]);

  if (!show) return null;
  const canExit = ready && minElapsed;
  return (
    <BootSequence
      ready={canExit}
      onDone={() => setShow(false)}
    />
  );
}

export function App() {
  return (
    <>
      <AmbientBackground />
      <BootGate />
      <ScrollToTop />
      <Routes>
        {/* Immersive surfaces render without the storefront chrome. */}
        <Route path="/play/:slug" element={<Player />} />
        <Route path="/bigscreen/:slug" element={<BigScreen />} />
        <Route path="/controller" element={<Controller />} />
        <Route path="/controller/:code" element={<Controller />} />
        <Route path="/remote" element={<Remote />} />
        <Route path="/remote/:code" element={<Remote />} />

        <Route
          path="/"
          element={
            <Shell>
              <Home />
            </Shell>
          }
        />
        <Route
          path="/games"
          element={
            <Shell>
              <Browse />
            </Shell>
          }
        />
        <Route
          path="/console"
          element={
            <Shell>
              <Console />
            </Shell>
          }
        />
        <Route
          path="/game/:slug"
          element={
            <Shell>
              <GameDetail />
            </Shell>
          }
        />
        <Route
          path="/login"
          element={
            <Shell>
              <Login />
            </Shell>
          }
        />
        <Route
          path="/register"
          element={
            <Shell>
              <Register />
            </Shell>
          }
        />
        <Route
          path="/account"
          element={
            <Shell>
              <Account />
            </Shell>
          }
        />

        <Route path="/developer" element={<DeveloperLayout />}>
          <Route index element={<DeveloperDashboard />} />
          <Route path="submissions" element={<DeveloperSubmissions />} />
          <Route path="submissions/:id" element={<DeveloperSubmissionDetail />} />
          <Route path="new" element={<DeveloperNewSubmission />} />
          <Route path="games" element={<DeveloperGames />} />
          <Route path="docs" element={<DeveloperDocs />} />
        </Route>
        <Route
          path="/developer/apply"
          element={
            <Shell>
              <DeveloperApply />
            </Shell>
          }
        />

        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminOverview />} />
          <Route path="submissions" element={<AdminSubmissions />} />
          <Route path="submissions/:id" element={<AdminSubmissionDetail />} />
          <Route path="games" element={<AdminGames />} />
          <Route path="new-game" element={<AdminNewGame />} />
          <Route path="developers" element={<AdminDevelopers />} />
          <Route path="categories" element={<AdminCategories />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="settings" element={<AdminSettings />} />
        </Route>

        <Route
          path="*"
          element={
            <Shell>
              <NotFound />
            </Shell>
          }
        />
      </Routes>
    </>
  );
}
