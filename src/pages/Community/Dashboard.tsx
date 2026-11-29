import { Link } from 'react-router-dom';
import { Activity, FilePlus2, Inbox, ShieldCheck } from 'lucide-react';
import type { Complaint, User } from '../../types';
import { currentUser, useStore } from '../../store';
import { isOverdue, isUnresolved, canVerify } from '../../services/verification/verdict';
import { ComplaintTable } from '../../components/complaints/ComplaintTable';
import { Empty, PageHeader, SectionTitle, Stat, StatusBadge } from '../../components/common/ui';
import { relTime, STATUS_META } from '../../utils/format';
import { XpDashboardSummary } from '../../components/xp/Xp';

function Activity_({ complaints, users, limit = 8 }: { complaints: Complaint[]; users: User[]; limit?: number }) {
  const rows = complaints
    .flatMap((c) => c.timeline.map((t) => ({ c, t })))
    .sort((a, b) => b.t.at.localeCompare(a.t.at))
    .slice(0, limit);
  if (!rows.length) return <Empty icon={<Activity className="w-5 h-5" />} title="No activity yet" desc="Status changes will appear here." />;
  const who = (id: string) => (id === 'system' ? 'SABOOT verdict engine' : users.find((u) => u.id === id)?.role === 'community' ? 'Community member' : users.find((u) => u.id === id)?.affiliation ?? 'Unknown');
  return (
    <ul className="divide-y divide-line">
      {rows.map(({ c, t }) => (
        <li key={t.id} className="px-5 py-3 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-[13px]"><Link to={`/app/complaints/${c.id}`} className="mono text-accent hover:underline">{c.id}</Link> <span className="text-ink-3">moved to</span> <span className="font-medium">{STATUS_META[t.to].label}</span></div>
            <div className="text-[12px] text-ink-3 truncate">{who(t.byUserId)} · {c.title}</div>
          </div>
          <span className="text-[12px] text-ink-4 whitespace-nowrap">{relTime(t.at)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const data = useStore((s) => s.data)!;
  const user = useStore((s) => currentUser(s))!;
  const cs = data.complaints;
  const byRecent = [...cs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const count = (f: (c: Complaint) => boolean, list = cs) => list.filter(f).length;

  if (user.role === 'authority') {
    const mine = cs.filter((c) => c.department === user.affiliation);
    return (
      <>
        <PageHeader eyebrow={user.affiliation} title={`Good to see you, ${user.name.split(' ')[0]}`} desc="Your department's complaints. You submit repair evidence; independent residents decide whether the closure is verified." actions={<Link to="/app/queue" className="btn-primary"><Inbox className="w-4 h-4" />Open work queue</Link>} />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
          <Stat label="New, awaiting acceptance" value={count((c) => c.status === 'REPORTED', mine)} />
          <Stat label="Pending repairs" value={count((c) => ['ASSIGNED', 'IN_PROGRESS'].includes(c.status), mine)} tone="accent" />
          <Stat label="Awaiting community check" value={count((c) => c.status === 'PENDING_VERIFICATION', mine)} />
          <Stat label="Failed or disputed" value={count((c) => ['NOT_VERIFIED', 'DISPUTED'].includes(c.status), mine)} tone="bad" hint="Needs rework" />
          <Stat label="Overdue" value={count((c) => isOverdue(c), mine)} tone="warn" />
        </div>
        <div className="grid lg:grid-cols-[1.6fr_1fr] gap-5">
          <div className="card"><SectionTitle right={<Link to="/app/queue" className="link text-[12px]">View queue</Link>}>Needs your action</SectionTitle>
            <ComplaintTable showDept={false} items={mine.filter((c) => ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'NOT_VERIFIED', 'DISPUTED'].includes(c.status)).slice(0, 8)} empty={{ title: 'Queue is clear', desc: 'No complaints need action from your department.' }} />
          </div>
          <div className="card"><SectionTitle>Recent activity</SectionTitle><Activity_ complaints={mine} users={data.users} /></div>
        </div>
      </>
    );
  }

  if (user.role === 'admin') {
    const verified = count((c) => c.status === 'VERIFIED_FIXED');
    const closedAttempts = count((c) => ['VERIFIED_FIXED', 'NOT_VERIFIED', 'DISPUTED'].includes(c.status));
    return (
      <>
        <PageHeader eyebrow="Platform overview" title="Accountability at a glance" desc="All figures are computed live from the shared complaint records and update as residents and departments act." />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-6">
          <Stat label="Total complaints" value={cs.length} />
          <Stat label="Newly reported" value={count((c) => c.status === 'REPORTED')} />
          <Stat label="Unresolved" value={count((c) => isUnresolved(c.status))} tone="accent" />
          <Stat label="Verified fixed" value={verified} tone="ok" />
          <Stat label="Disputed closures" value={count((c) => c.status === 'DISPUTED')} tone="warn" />
          <Stat label="Closure pass rate" value={closedAttempts ? `${Math.round((verified / closedAttempts) * 100)}%` : '—'} hint={`${verified} of ${closedAttempts} judged closures`} />
        </div>
        <div className="grid lg:grid-cols-[1.6fr_1fr] gap-5">
          <div className="card"><SectionTitle right={<Link to="/app/complaints" className="link text-[12px]">All complaints</Link>}>Status distribution</SectionTitle>
            <div className="p-5 space-y-2.5">
              {(Object.keys(STATUS_META) as (keyof typeof STATUS_META)[]).map((s) => {
                const n = count((c) => c.status === s);
                return (
                  <div key={s} className="grid grid-cols-[200px_1fr_32px] items-center gap-3 text-[13px]">
                    <StatusBadge status={s} short />
                    <div className="h-2 bg-paper-2 rounded-sm overflow-hidden"><div className="h-full bg-ink" style={{ width: `${cs.length ? (n / cs.length) * 100 : 0}%` }} /></div>
                    <span className="tabular-nums text-right">{n}</span>
                  </div>
                );
              })}
            </div>
            <div className="divider" />
            <SectionTitle>Disputed and not-verified closures</SectionTitle>
            <ComplaintTable items={cs.filter((c) => ['DISPUTED', 'NOT_VERIFIED'].includes(c.status))} empty={{ title: 'No contested closures', desc: 'Every judged repair has been verified.' }} />
          </div>
          <div className="card"><SectionTitle>Recent activity</SectionTitle><Activity_ complaints={cs} users={data.users} limit={12} /></div>
        </div>
      </>
    );
  }

  const toVerify = cs.filter((c) => canVerify(c, user, data.verifications).ok);
  const mine = byRecent.filter((c) => c.reporterId === user.id);
  return (
    <>
      <PageHeader eyebrow="Community" title={`Hello, ${user.name.split(' ')[0]}`} desc="Report public-space problems and independently verify repairs in your city." actions={<><Link to="/app/verify" className="btn-secondary"><ShieldCheck className="w-4 h-4" />Verify repairs{toVerify.length > 0 && <span className="ml-0.5 h-5 min-w-5 px-1 rounded bg-accent text-white text-[11px] grid place-items-center">{toVerify.length}</span>}</Link><Link to="/app/report" className="btn-primary"><FilePlus2 className="w-4 h-4" />Report an issue</Link></>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Stat label="Total reported issues" value={cs.length} />
        <Stat label="In progress" value={count((c) => ['ASSIGNED', 'IN_PROGRESS'].includes(c.status))} tone="accent" />
        <Stat label="Awaiting verification" value={count((c) => c.status === 'PENDING_VERIFICATION')} hint={`${toVerify.length} you can verify`} />
        <Stat label="Verified fixes" value={count((c) => c.status === 'VERIFIED_FIXED')} tone="ok" />
      </div>
      <XpDashboardSummary />
      <div className="grid lg:grid-cols-[1.6fr_1fr] gap-5">
        <div className="card"><SectionTitle right={<Link to="/app/complaints" className="link text-[12px]">View all</Link>}>Recent complaints</SectionTitle><ComplaintTable items={byRecent.slice(0, 7)} /></div>
        <div className="card"><SectionTitle>Your reports</SectionTitle>
          {mine.length ? (
            <ul className="divide-y divide-line">{mine.slice(0, 6).map((c) => (
              <li key={c.id}><Link to={`/app/complaints/${c.id}`} className="block px-5 py-3 hover:bg-paper"><div className="flex justify-between gap-2"><span className="mono text-ink-3">{c.id}</span><StatusBadge status={c.status} short /></div><div className="text-[13px] font-medium mt-1 truncate">{c.title}</div></Link></li>
            ))}</ul>
          ) : <Empty icon={<FilePlus2 className="w-5 h-5" />} title="No reports yet" desc="Issues you report will be tracked here." action={<Link to="/app/report" className="btn-secondary btn-sm">Report an issue</Link>} />}
        </div>
      </div>
    </>
  );
}
