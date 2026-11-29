import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Inbox, RotateCcw, Scale, ShieldCheck, Users as UsersIcon } from 'lucide-react';
import type { Complaint } from '../../types';
import { currentUser, resetDemo, useStore } from '../../store';
import { canVerify, computeVerdict, isOverdue, latestEvidence, votesForRound } from '../../services/verification/verdict';
import { ComplaintTable } from '../../components/complaints/ComplaintTable';
import { PhotoFrame } from '../../components/evidence/EvidencePanel';
import { DemoTag, Empty, Modal, PageHeader, SectionTitle, StatusBadge, useToast } from '../../components/common/ui';
import { cx, fmtDate, relTime } from '../../utils/format';

export function VerifyQueue() {
  const data = useStore((s) => s.data)!;
  const user = useStore((s) => currentUser(s))!;
  const pending = data.complaints.filter((c) => c.status === 'PENDING_VERIFICATION');
  const eligible = pending.filter((c) => canVerify(c, user, data.verifications).ok);
  const blocked = pending.filter((c) => !canVerify(c, user, data.verifications).ok);
  return (
    <>
      <PageHeader eyebrow="Independent verification" title="Verify repairs" desc="Departments have claimed these problems are fixed. Visit the location and record what you see. Two independent verifications are required." />
      {eligible.length ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {eligible.map((c) => {
            const ev = latestEvidence(c)!;
            const n = votesForRound(c, data.verifications).length;
            return (
              <Link key={c.id} to={`/app/complaints/${c.id}`} className="card overflow-hidden hover:border-ink-4 transition-colors group">
                <div className="grid grid-cols-2 gap-px bg-line">
                  <PhotoFrame photo={c.beforePhotoId ? data.photos[c.beforePhotoId] : undefined} label="Before" className="!rounded-none !border-0" />
                  <PhotoFrame photo={data.photos[ev.photoId]} label="After" className="!rounded-none !border-0" />
                </div>
                <div className="p-4">
                  <div className="flex justify-between items-center"><span className="mono text-ink-3">{c.id}</span><span className="text-[12px] text-ink-3 tabular-nums">{n}/2 verified</span></div>
                  <div className="font-medium mt-1 group-hover:text-accent">{c.title}</div>
                  <div className="text-[12px] text-ink-3 mt-0.5">{c.landmark || c.area} · {c.area}</div>
                  {ev.checks.some((x) => x.result === 'FAIL') && <div className="text-[12px] text-bad mt-2">Repair photo flagged by integrity checks</div>}
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="card"><Empty icon={<ShieldCheck className="w-5 h-5" />} title="Nothing for you to verify" desc="There are no repairs awaiting an independent verification from you right now." /></div>
      )}
      {blocked.length > 0 && (
        <div className="card mt-6"><SectionTitle>Awaiting others</SectionTitle>
          <ul className="divide-y divide-line">{blocked.map((c) => (
            <li key={c.id} className="px-5 py-3 flex items-center gap-3 text-[13px]"><Link to={`/app/complaints/${c.id}`} className="mono text-accent">{c.id}</Link><span className="flex-1 truncate">{c.title}</span><span className="text-ink-3 text-[12px] hidden sm:inline">{(canVerify(c, user, data.verifications) as { error: string }).error}</span></li>
          ))}</ul>
        </div>
      )}
    </>
  );
}

const TABS = [
  { k: 'new', l: 'New', f: (c: Complaint) => c.status === 'REPORTED' },
  { k: 'work', l: 'Pending repair', f: (c: Complaint) => c.status === 'ASSIGNED' || c.status === 'IN_PROGRESS' },
  { k: 'rework', l: 'Needs rework', f: (c: Complaint) => c.status === 'NOT_VERIFIED' || c.status === 'DISPUTED' },
  { k: 'verify', l: 'Awaiting community', f: (c: Complaint) => c.status === 'PENDING_VERIFICATION' },
  { k: 'done', l: 'Verified', f: (c: Complaint) => c.status === 'VERIFIED_FIXED' },
];

export function AuthorityQueue() {
  const data = useStore((s) => s.data)!;
  const user = useStore((s) => currentUser(s))!;
  const mine = data.complaints.filter((c) => c.department === user.affiliation).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const [tab, setTab] = useState('new');
  const t = TABS.find((x) => x.k === tab)!;
  return (
    <>
      <PageHeader eyebrow={user.affiliation} title="Work queue" desc="Accept complaints, record progress and submit after-repair evidence. Oldest first." />
      <div className="card">
        <div className="flex overflow-x-auto border-b border-line px-2">
          {TABS.map((x) => {
            const n = mine.filter(x.f).length;
            return (
              <button key={x.k} onClick={() => setTab(x.k)} className={cx('h-11 px-3 text-[13px] border-b-2 -mb-px whitespace-nowrap flex items-center gap-1.5', tab === x.k ? 'border-ink text-ink font-medium' : 'border-transparent text-ink-3 hover:text-ink')}>
                {x.l}<span className="text-[11px] tabular-nums px-1.5 rounded bg-paper-2 text-ink-3">{n}</span>
              </button>
            );
          })}
        </div>
        <ComplaintTable showDept={false} items={mine.filter(t.f)} empty={{ title: 'Nothing here', desc: `No complaints in "${t.l}" for ${user.affiliation}.` }} />
      </div>
      <p className="text-[12px] text-ink-4 mt-3 flex items-center gap-1.5"><Inbox className="w-3.5 h-3.5" />{mine.filter((c) => isOverdue(c)).length} of your complaints are past their service target.</p>
    </>
  );
}

export function DisputedLedger() {
  const data = useStore((s) => s.data)!;
  const user = useStore((s) => currentUser(s))!;
  const rows = data.complaints.filter((c) => c.status === 'DISPUTED' || c.status === 'NOT_VERIFIED' || c.timeline.some((t) => t.to === 'DISPUTED'));
  return (
    <>
      <PageHeader eyebrow="Public record" title="Disputed-closure ledger" desc="Repairs that a department claimed as done but that the community or the evidence checks did not accept. Entries stay on the ledger even after rework." />
      {rows.length ? (
        <div className="space-y-4">
          {rows.map((c) => {
            const ev = latestEvidence(c);
            const votes = votesForRound(c, data.verifications);
            const verdict = ev ? computeVerdict(ev.checks, votes) : null;
            return (
              <div key={c.id} className="card overflow-hidden">
                <div className="grid md:grid-cols-[260px_1fr]">
                  <PhotoFrame photo={ev ? data.photos[ev.photoId] : undefined} label="Claimed repair" className="!rounded-none !border-0 md:border-r md:!border-line [&_img]:max-h-56 md:[&_img]:max-h-none" />
                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-2 justify-between">
                      <div className="flex items-center gap-2"><Link to={`/app/complaints/${c.id}`} className="mono text-accent">{c.id}</Link>{c.demo && <DemoTag />}</div>
                      <StatusBadge status={c.status} />
                    </div>
                    <Link to={`/app/complaints/${c.id}`} className="block font-semibold mt-1.5 hover:text-accent">{c.title}</Link>
                    <div className="text-[12px] text-ink-3">{c.area} · {c.department}{ev && ` · evidence ${fmtDate(ev.submittedAt)}`}</div>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {votes.map((v) => <span key={v.id} className={cx('text-[12px] px-2 py-1 rounded border', v.vote === 'FIXED' ? 'border-ok/30 bg-ok-soft text-ok' : 'border-bad/30 bg-bad-soft text-bad')}>{v.vote === 'FIXED' ? 'Fixed' : 'Not fixed'}{v.comment && ` — "${v.comment}"`}</span>)}
                      {ev?.checks.filter((x) => x.result === 'FAIL').map((x) => <span key={x.code} className="text-[12px] px-2 py-1 rounded border border-bad/30 bg-bad-soft text-bad">Flag: {x.label}</span>)}
                    </div>
                    <div className="text-[13px] mt-3"><span className="text-ink-3">Reason: </span>{verdict ? verdict.reason : 'Earlier round disputed; currently being reworked.'}</div>
                    {user.role === 'admin' && <div className="text-[12px] text-ink-4 mt-2">{c.escalations.length} escalation(s)</div>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : <div className="card"><Empty icon={<Scale className="w-5 h-5" />} title="No disputed closures" desc="Every submitted repair has been accepted by independent verifiers." /></div>}
    </>
  );
}

export function Escalations() {
  const data = useStore((s) => s.data)!;
  const now = Date.now();
  const escalated = data.complaints.filter((c) => c.escalations.length).sort((a, b) => b.escalations.length - a.escalations.length);
  const candidates = data.complaints.filter((c) => !c.escalations.length && (c.status === 'NOT_VERIFIED' || c.status === 'DISPUTED' || isOverdue(c, now)));
  return (
    <>
      <PageHeader eyebrow="Accountability" title="Escalation queue" desc="Complaints that failed verification or passed their service target. Escalations are tracked inside SABOOT; nothing is sent to any department automatically." />
      <div className="card mb-5"><SectionTitle right={<span className="text-[12px] text-ink-3">{escalated.length}</span>}>Escalated</SectionTitle>
        {escalated.length ? (
          <div className="overflow-x-auto"><table className="table"><thead><tr><th>ID</th><th>Issue</th><th>Level</th><th className="hidden md:table-cell">Latest reason</th><th>Status</th></tr></thead><tbody>
            {escalated.map((c) => { const e = c.escalations[c.escalations.length - 1]; return (
              <tr key={c.id}><td><Link className="mono text-accent" to={`/app/complaints/${c.id}`}>{c.id}</Link></td><td className="min-w-[200px]"><div className="font-medium">{c.title}</div><div className="text-[12px] text-ink-3">{c.department}</div></td><td><span className="inline-flex items-center gap-1 text-bad font-medium"><ArrowUpRight className="w-3.5 h-3.5" />L{e.level}</span></td><td className="hidden md:table-cell text-ink-2 max-w-sm">{e.reason}<div className="text-[11.5px] text-ink-4">{relTime(e.at)}</div></td><td><StatusBadge status={c.status} short /></td></tr>
            ); })}
          </tbody></table></div>
        ) : <Empty icon={<ArrowUpRight className="w-5 h-5" />} title="No escalations" desc="Nothing has been escalated yet." />}
      </div>
      <div className="card"><SectionTitle right={<span className="text-[12px] text-ink-3">{candidates.length}</span>}>Eligible for escalation</SectionTitle>
        <ComplaintTable items={candidates} empty={{ title: 'Nothing eligible', desc: 'No overdue or unverified complaints without an escalation.' }} />
      </div>
    </>
  );
}

export function UsersPage() {
  const data = useStore((s) => s.data)!;
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const stat = (id: string) => ({ reports: data.complaints.filter((c) => c.reporterId === id).length, votes: data.verifications.filter((v) => v.userId === id).length, evidence: data.complaints.reduce((n, c) => n + c.evidence.filter((e) => e.submittedBy === id).length, 0) });
  async function reset() {
    setBusy(true);
    const r = await resetDemo();
    setBusy(false);
    setConfirm(false);
    toast(r.ok ? 'ok' : 'bad', r.ok ? 'Demo data restored.' : r.error);
  }
  return (
    <>
      <PageHeader eyebrow="Platform" title="Users and roles" desc="Demo identities in this environment and their activity." actions={<button className="btn-secondary" onClick={() => setConfirm(true)}><RotateCcw className="w-4 h-4" />Reset demo data</button>} />
      <div className="card overflow-x-auto">
        <table className="table"><thead><tr><th>Name</th><th>Role</th><th className="hidden md:table-cell">Affiliation</th><th className="text-right">Reports</th><th className="text-right">Verifications</th><th className="text-right">Evidence</th></tr></thead><tbody>
          {data.users.map((u) => { const s = stat(u.id); return (
            <tr key={u.id}><td><div className="font-medium">{u.name}</div><div className="text-[12px] text-ink-3">{u.email}</div></td><td className="capitalize">{u.role}</td><td className="hidden md:table-cell text-ink-2">{u.affiliation}</td><td className="text-right tabular-nums">{s.reports}</td><td className="text-right tabular-nums">{s.votes}</td><td className="text-right tabular-nums">{s.evidence}</td></tr>
          ); })}
        </tbody></table>
      </div>
      <p className="text-[12px] text-ink-4 mt-3 flex items-center gap-1.5"><UsersIcon className="w-3.5 h-3.5" />Identities are simulated. A production system would require verified accounts to prevent one person voting under several names.</p>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Reset demo data?" footer={<><button className="btn-secondary" onClick={() => setConfirm(false)}>Cancel</button><button className="btn-danger" onClick={reset} disabled={busy}>Reset everything</button></>}>
        <p className="text-[13px]">All complaints, photos and verifications created in this browser will be deleted and replaced with the original demo data. This cannot be undone.</p>
      </Modal>
    </>
  );
}

export function NotFound() {
  return (
    <div className="min-h-[60vh] grid place-items-center text-center px-5">
      <div><div className="mono text-ink-3">404</div><h1 className="text-[22px] font-semibold mt-2">This page does not exist</h1><p className="text-ink-3 mt-1">The link may be broken or the page may have moved.</p><Link to="/" className="btn-secondary mt-5">Go to home</Link></div>
    </div>
  );
}
