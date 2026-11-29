import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { useConvexAuth, useQuery } from 'convex/react';
import { api } from '../convex/_generated/api';
import { ToastProvider, Logo, Spinner } from './components/common/ui';
import { RequireAuth, RequireRole } from './components/layout/AppShell';
import { applyServerState, useStore } from './store';
import { missingBackend } from './lib/convex';
import Landing from './pages/Landing/Landing';
import Login from './pages/Login/Login';
import Dashboard from './pages/Community/Dashboard';
import ComplaintList from './pages/Complaints/ComplaintList';
// Map pages pull in Leaflet, so they load on demand.
const ReportIssue = lazy(() => import('./pages/Community/ReportIssue'));
const ComplaintDetail = lazy(() => import('./pages/Complaints/ComplaintDetail'));
const RewardsPage = lazy(() => import('./pages/Rewards'));
const CertificatePage = lazy(() => import('./pages/Rewards').then((m) => ({ default: m.CertificatePage })));
const RewardsAdmin = lazy(() => import('./pages/Rewards/Admin'));
const AbuseAdmin = lazy(() => import('./pages/Accountability/AbuseAdmin'));
const StandingPage = lazy(() => import('./pages/Account/Standing'));
const pageFallback = <div className="py-16 grid place-items-center text-ink-3 text-[13px]"><span className="flex items-center gap-2"><Spinner />Loading…</span></div>;
import { AuthorityQueue, DisputedLedger, Escalations, NotFound, UsersPage, VerifyQueue } from './pages/Accountability';
import { Corridors, NightWalk } from './pages/NightWalkAudit';

/** Mirrors Convex auth state and the reactive snapshot into the store the pages read from. */
function useServerSync() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const snap = useQuery(api.dashboard.snapshot, isAuthenticated ? {} : 'skip');
  useEffect(() => {
    if (isLoading) return applyServerState({ ready: false });
    if (!isAuthenticated) return applyServerState({ ready: true, syncing: false, data: null, userId: null });
    if (snap === undefined) return applyServerState({ ready: true, syncing: true });
    applyServerState({ ready: true, syncing: false, data: snap?.data ?? null, userId: snap?.me ?? null });
  }, [isLoading, isAuthenticated, snap]);
}

export default function App() {
  useServerSync();
  const ready = useStore((s) => s.ready);
  const error = useStore((s) => s.error) ?? (missingBackend ? 'The app was built without VITE_CONVEX_URL, so it cannot reach its backend.' : null);
  if (!ready || error)
    return (
      <div className="min-h-screen grid place-items-center">
        <div className="flex flex-col items-center gap-4 text-ink-3 text-[13px]">
          <Logo size="lg" />
          {error ? <span className="text-bad max-w-sm text-center">{error}</span> : <span className="flex items-center gap-2"><Spinner />Connecting to SABOOT…</span>}
        </div>
      </div>
    );
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/app" element={<RequireAuth />}>
            <Route index element={<Dashboard />} />
            <Route path="report" element={<RequireRole roles={['community']}><Suspense fallback={pageFallback}><ReportIssue /></Suspense></RequireRole>} />
            <Route path="verify" element={<RequireRole roles={['community']}><VerifyQueue /></RequireRole>} />
            <Route path="queue" element={<RequireRole roles={['authority']}><AuthorityQueue /></RequireRole>} />
            <Route path="complaints" element={<RequireRole roles={['community', 'admin']}><ComplaintList /></RequireRole>} />
            <Route path="complaints/:id" element={<Suspense fallback={pageFallback}><ComplaintDetail /></Suspense>} />
            <Route path="disputed" element={<DisputedLedger />} />
            <Route path="escalations" element={<Escalations />} />
            <Route path="corridors" element={<Corridors />} />
            <Route path="night-walk" element={<NightWalk />} />
            <Route path="users" element={<RequireRole roles={['admin']}><UsersPage /></RequireRole>} />
            <Route path="rewards" element={<Suspense fallback={pageFallback}><RewardsPage /></Suspense>} />
            <Route path="rewards/certificate/:id" element={<Suspense fallback={pageFallback}><CertificatePage /></Suspense>} />
            <Route path="rewards-admin" element={<RequireRole roles={['admin']}><Suspense fallback={pageFallback}><RewardsAdmin /></Suspense></RequireRole>} />
            <Route path="abuse" element={<RequireRole roles={['admin']}><Suspense fallback={pageFallback}><AbuseAdmin /></Suspense></RequireRole>} />
            <Route path="standing" element={<Suspense fallback={pageFallback}><StandingPage /></Suspense>} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
