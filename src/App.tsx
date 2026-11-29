import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider, Logo, Spinner } from './components/common/ui';
import { RequireAuth, RequireRole } from './components/layout/AppShell';
import { useStore } from './store';
import Landing from './pages/Landing/Landing';
import Login from './pages/Login/Login';
import Dashboard from './pages/Community/Dashboard';
import ReportIssue from './pages/Community/ReportIssue';
import ComplaintList from './pages/Complaints/ComplaintList';
import ComplaintDetail from './pages/Complaints/ComplaintDetail';
import { AuthorityQueue, DisputedLedger, Escalations, NotFound, UsersPage, VerifyQueue } from './pages/Accountability';
import { Corridors, NightWalk } from './pages/NightWalkAudit';

export default function App() {
  const ready = useStore((s) => s.ready);
  const error = useStore((s) => s.error);
  if (!ready || error)
    return (
      <div className="min-h-screen grid place-items-center">
        <div className="flex flex-col items-center gap-4 text-ink-3 text-[13px]">
          <Logo size="lg" />
          {error ? <span className="text-bad">{error} Reload the page to try again.</span> : <span className="flex items-center gap-2"><Spinner />Preparing demo data and hashing photos…</span>}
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
            <Route path="report" element={<RequireRole roles={['community']}><ReportIssue /></RequireRole>} />
            <Route path="verify" element={<RequireRole roles={['community']}><VerifyQueue /></RequireRole>} />
            <Route path="queue" element={<RequireRole roles={['authority']}><AuthorityQueue /></RequireRole>} />
            <Route path="complaints" element={<RequireRole roles={['community', 'admin']}><ComplaintList /></RequireRole>} />
            <Route path="complaints/:id" element={<ComplaintDetail />} />
            <Route path="disputed" element={<DisputedLedger />} />
            <Route path="escalations" element={<Escalations />} />
            <Route path="corridors" element={<Corridors />} />
            <Route path="night-walk" element={<NightWalk />} />
            <Route path="users" element={<RequireRole roles={['admin']}><UsersPage /></RequireRole>} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
