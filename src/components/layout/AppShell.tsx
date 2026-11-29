import { useState, type ReactNode } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AlertOctagon, ArrowUpRight, Award, Bell, ClipboardList, FilePlus2, Gauge, Gift, Inbox, LogOut, Map, Menu, MoonStar, Scale, ShieldAlert, ShieldCheck, Users, X } from 'lucide-react';
import { useAuthActions } from '@convex-dev/auth/react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Role } from '../../types';
import { currentUser, useStore } from '../../store';
import { cx } from '../../utils/format';
import { Logo, Spinner } from '../common/ui';

interface Item { to: string; label: string; icon: ReactNode; roles: Role[] }
const NAV: { group: string; items: Item[] }[] = [
  {
    group: 'Workspace',
    items: [
      { to: '/app', label: 'Dashboard', icon: <Gauge className="w-4 h-4" />, roles: ['community', 'authority', 'admin'] },
      { to: '/app/report', label: 'Report an issue', icon: <FilePlus2 className="w-4 h-4" />, roles: ['community'] },
      { to: '/app/complaints', label: 'All complaints', icon: <ClipboardList className="w-4 h-4" />, roles: ['community', 'admin'] },
      { to: '/app/verify', label: 'Verify repairs', icon: <ShieldCheck className="w-4 h-4" />, roles: ['community'] },
      { to: '/app/queue', label: 'Work queue', icon: <Inbox className="w-4 h-4" />, roles: ['authority'] },
      { to: '/app/rewards', label: 'Rewards', icon: <Award className="w-4 h-4" />, roles: ['community', 'admin'] },
    ],
  },
  {
    group: 'Accountability',
    items: [
      { to: '/app/disputed', label: 'Disputed ledger', icon: <Scale className="w-4 h-4" />, roles: ['community', 'authority', 'admin'] },
      { to: '/app/escalations', label: 'Escalations', icon: <ArrowUpRight className="w-4 h-4" />, roles: ['community', 'authority', 'admin'] },
      { to: '/app/corridors', label: 'Corridor comparison', icon: <Map className="w-4 h-4" />, roles: ['community', 'authority', 'admin'] },
      { to: '/app/night-walk', label: 'Night-walk audit', icon: <MoonStar className="w-4 h-4" />, roles: ['community', 'authority', 'admin'] },
    ],
  },
  { group: 'Platform', items: [{ to: '/app/users', label: 'Users & roles', icon: <Users className="w-4 h-4" />, roles: ['admin'] }, { to: '/app/abuse', label: 'Abuse management', icon: <ShieldAlert className="w-4 h-4" />, roles: ['admin'] }, { to: '/app/rewards-admin', label: 'Rewards management', icon: <Gift className="w-4 h-4" />, roles: ['admin'] }] },
  { group: 'Account', items: [{ to: '/app/standing', label: 'Account standing', icon: <ShieldCheck className="w-4 h-4" />, roles: ['community'] }] },
];

const ROLE_LABEL: Record<Role, string> = { community: 'Community member', authority: 'Authority', admin: 'Platform admin' };

function NotificationBell() {
  const items = useQuery(api.xp.notifications) ?? [];
  const markRead = useMutation(api.xp.markNotificationsRead);
  const [open, setOpen] = useState(false);
  const unread = items.filter((n) => !n.read).length;
  return (
    <div className="relative">
      <button className="btn-ghost btn-sm !px-2 relative" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => { setOpen((o) => !o); if (unread) void markRead({}); }} data-testid="notif-bell">
        <Bell className="w-4 h-4" />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-accent text-white text-[10px] font-semibold grid place-items-center tabular-nums" data-testid="notif-count">{unread}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-50 w-[320px] max-w-[calc(100vw-2rem)] card shadow-lg overflow-hidden" data-testid="notif-panel">
            <div className="px-4 py-2.5 border-b border-line text-[12px] font-semibold">Notifications</div>
            {items.length ? (
              <ul className="max-h-80 overflow-y-auto divide-y divide-line">{items.map((n) => (
                <li key={n.id} className={cx('px-4 py-3', !n.read && 'bg-accent-soft/40')}>
                  <div className="text-[13px] font-medium">{n.title}</div>
                  <div className="text-[12px] text-ink-3 mt-0.5">{n.body}</div>
                  <div className="text-[11px] text-ink-4 mt-1">{new Date(n.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</div>
                </li>
              ))}</ul>
            ) : <div className="px-4 py-6 text-[12.5px] text-ink-3 text-center">No notifications yet.</div>}
            <NavLink to="/app/rewards" onClick={() => setOpen(false)} className="block px-4 py-2.5 border-t border-line text-[12px] text-accent hover:bg-paper">Open XP wallet and rewards</NavLink>
          </div>
        </>
      )}
    </div>
  );
}

export function RequireAuth() {
  const user = useStore((s) => currentUser(s));
  const syncing = useStore((s) => s.syncing);
  const loc = useLocation();
  if (syncing) return <div className="min-h-screen grid place-items-center text-ink-3 text-[13px]"><span className="flex items-center gap-2"><Spinner />Loading your workspace…</span></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <AppShell />;
}

/** Route-level permission check. Store actions re-check permissions independently. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = useStore((s) => currentUser(s));
  if (!user || !roles.includes(user.role))
    return (
      <div className="card card-pad max-w-lg mx-auto mt-10 text-center">
        <AlertOctagon className="w-6 h-6 mx-auto text-bad" />
        <h1 className="text-[17px] font-semibold mt-3">You do not have access to this page</h1>
        <p className="text-ink-3 mt-1.5">This area is restricted to {roles.map((r) => ROLE_LABEL[r].toLowerCase()).join(' or ')} accounts. You are signed in as {user ? ROLE_LABEL[user.role].toLowerCase() : 'a guest'}.</p>
        <NavLink to="/app" className="btn-secondary mt-5">Back to dashboard</NavLink>
      </div>
    );
  return <>{children}</>;
}

function AppShell() {
  const user = useStore((s) => currentUser(s))!;
  const { signOut } = useAuthActions();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  const side = (
    <nav className="flex flex-col h-full">
      <div className="px-5 h-14 flex items-center border-b border-white/10"><Logo inverse /></div>
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV.map((g) => {
          const items = g.items.filter((i) => i.roles.includes(user.role));
          if (!items.length) return null;
          return (
            <div key={g.group}>
              <div className="px-2.5 mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/40">{g.group}</div>
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.to === '/app'} onClick={() => setOpen(false)}
                  className={({ isActive }) => cx('flex items-center gap-2.5 px-2.5 h-9 rounded-md text-[13px] transition-colors', isActive ? 'bg-white text-ink font-medium' : 'text-white/75 hover:text-white hover:bg-white/10')}>
                  {i.icon}{i.label}
                </NavLink>
              ))}
            </div>
          );
        })}
      </div>
      <div className="p-3 border-t border-white/10">
        <div className="px-2.5 py-2">
          <div className="text-[13px] text-white font-medium truncate">{user.name}</div>
          <div className="text-[11.5px] text-white/50 truncate">{ROLE_LABEL[user.role]} · {user.affiliation}</div>
        </div>
        <button className="w-full flex items-center gap-2.5 px-2.5 h-9 rounded-md text-[13px] text-white/75 hover:text-white hover:bg-white/10" onClick={async () => { await signOut(); nav('/login'); }}>
          <LogOut className="w-4 h-4" />Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-[248px] print:!pl-0">
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-[248px] bg-ink print:!hidden">{side}</aside>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[264px] bg-ink fade-up">{side}</aside>
        </div>
      )}
      <header className="sticky top-0 z-30 h-14 bg-paper/90 backdrop-blur border-b border-line flex items-center gap-3 px-4 lg:px-8 print:hidden">
        <button className="lg:hidden btn-ghost btn-sm !px-1.5" onClick={() => setOpen((o) => !o)} aria-label="Open navigation">{open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}</button>
        <div className="lg:hidden"><Logo /></div>
        <div className="hidden lg:block text-[12px] text-ink-3">Pune · Shared live records{user.isDemo ? ' · You are using a demo identity' : ''}. Not connected to any municipal system.</div>
        <div className="ml-auto flex items-center gap-2">
          <NotificationBell />
          {user.isDemo && <span className="text-[11px] font-semibold px-1.5 h-5 inline-flex items-center rounded border border-line-2 text-ink-3">DEMO</span>}
          <span className="hidden sm:inline-flex h-7 items-center px-2.5 rounded border border-line-2 bg-white text-[12px] text-ink-2">{ROLE_LABEL[user.role]}</span>
        </div>
      </header>
      <main className="px-4 lg:px-8 py-6 lg:py-8 max-w-[1240px]"><Outlet /></main>
    </div>
  );
}
