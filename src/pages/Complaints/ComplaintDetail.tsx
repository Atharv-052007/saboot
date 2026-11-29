import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Clock, Copy, FileText, Hammer, Lock, MapPin, PlayCircle, Upload, UserCheck } from 'lucide-react';
import type { Complaint, Photo, User } from '../../types';
import { authorityUpdate, currentUser, escalate, submitEvidence, useStore } from '../../store';
import { AUTHORITY_TRANSITIONS, canEscalate, dueAt, isOverdue, latestEvidence } from '../../services/verification/verdict';
import { escalationLetter } from '../../services/analytics/letter';
import { EvidencePanel } from '../../components/evidence/EvidencePanel';
import { LocationView } from '../../components/location/LocationView';
import { CaseEvidenceCard, ModerationCard } from '../../components/moderation/ModerationCards';
import { PhotoUpload } from '../../components/evidence/PhotoUpload';
import { VerificationPanel, displayName } from '../../components/verification/VerificationPanel';
import { DemoTag, Modal, Notice, SectionTitle, Spinner, StatusBadge, useToast } from '../../components/common/ui';
import { cx, fmtDate, relTime, STATUS_META } from '../../utils/format';

function AuthorityActions({ c, user }: { c: Complaint; user: User }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [repairNote, setRepairNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (c.department !== user.affiliation)
    return <Notice icon={<Lock className="w-4 h-4" />}>This complaint is handled by {c.department}. You can view it but not update it.</Notice>;
  const next = AUTHORITY_TRANSITIONS[c.status] ?? [];

  async function move(to: Complaint['status']) {
    if (busy) return;
    setBusy(true);
    const r = await authorityUpdate(c.id, to, note);
    setBusy(false);
    if (!r.ok) return toast('bad', r.error);
    setNote('');
    toast('ok', `Status updated to ${STATUS_META[to].label}.`);
  }
  async function submit() {
    if (!photo || busy) return;
    setBusy(true);
    const r = await submitEvidence(c.id, photo, repairNote);
    setBusy(false);
    setConfirm(false);
    if (!r.ok) return toast('bad', r.error);
    setPhoto(null);
    setRepairNote('');
    toast('ok', 'Repair evidence submitted. The complaint now awaits independent community verification.');
  }

  return (
    <div className="card" data-testid="authority-actions">
      <SectionTitle>Department actions</SectionTitle>
      <div className="p-5 space-y-4">
        {next.length > 0 && (
          <div>
            <label className="label" htmlFor="anote">Note for the timeline <span className="text-ink-4 font-normal">(optional)</span></label>
            <input id="anote" className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={next[0] === 'ASSIGNED' ? 'e.g. Assigned to ward 12 crew' : 'e.g. Crew on site, cable being replaced'} />
            <div className="flex flex-wrap gap-2 mt-3">
              {next.map((to) => (
                <button key={to} className="btn-primary" onClick={() => move(to)} disabled={busy} data-testid={`move-${to}`}>
                  {to === 'ASSIGNED' ? <UserCheck className="w-4 h-4" /> : <PlayCircle className="w-4 h-4" />}
                  {to === 'ASSIGNED' ? 'Accept complaint' : c.status === 'ASSIGNED' ? 'Start work' : 'Reopen work'}
                </button>
              ))}
            </div>
            {(c.status === 'NOT_VERIFIED' || c.status === 'DISPUTED') && <p className="help">The previous repair was not verified. Reopen work, then submit new evidence for a fresh verification round.</p>}
          </div>
        )}
        {c.status === 'IN_PROGRESS' && (
          <div className="space-y-3">
            <PhotoUpload label="After-repair photo" value={photo} onChange={setPhoto} uploadedBy={user.id}
              samples={[{ label: 'Genuine repair', url: c.category === 'Broken footpath' ? '/demo/footpath-fixed.jpg' : c.category === 'Pothole' ? '/demo/pothole-fixed.jpg' : '/demo/streetlight-fixed.jpg' }, { label: 'Reused old photo', url: '/demo/streetlight-fake.jpg' }]} />
            <div>
              <label className="label" htmlFor="rnote">Repair notes</label>
              <textarea id="rnote" rows={3} className="input" maxLength={500} value={repairNote} onChange={(e) => setRepairNote(e.target.value)} placeholder="What was repaired, by whom, and when?" />
            </div>
            <button className="btn-accent w-full h-10" disabled={!photo || repairNote.trim().length < 10} onClick={() => setConfirm(true)} data-testid="submit-evidence"><Upload className="w-4 h-4" />Submit repair evidence</button>
            {photo && repairNote.trim().length < 10 && <p className="help">Add repair notes of at least 10 characters.</p>}
          </div>
        )}
        {c.status === 'PENDING_VERIFICATION' && <Notice tone="accent">Evidence submitted. The verdict now depends on two independent community verifications. Departments cannot mark a complaint as Verified Fixed.</Notice>}
        {c.status === 'VERIFIED_FIXED' && <Notice tone="ok">Closed and verified by the community.</Notice>}
        <p className="text-[11.5px] text-ink-4 flex items-center gap-1.5"><Lock className="w-3 h-3" />"Verified Fixed" is not available to departments. It is only set by the verdict engine.</p>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Submit repair evidence?"
        footer={<><button className="btn-secondary" onClick={() => setConfirm(false)}>Cancel</button><button className="btn-accent" onClick={submit} disabled={busy} data-testid="confirm-evidence">{busy && <Spinner />}Submit for verification</button></>}>
        <p className="text-[13px]">The photo will be checked against every stored photo, and the complaint will move to <b>Pending Community Verification</b>. You will not be able to change this evidence afterwards.</p>
      </Modal>
    </div>
  );
}

function Escalation({ c, user }: { c: Complaint; user: User }) {
  const data = useStore((s) => s.data)!;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [letter, setLetter] = useState(false);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const perm = canEscalate(c, user);
  const eligible = c.status === 'NOT_VERIFIED' || c.status === 'DISPUTED' || isOverdue(c);
  if (!eligible && !c.escalations.length) return null;
  const text = escalationLetter(c, data.verifications);

  async function go() {
    if (sending) return;
    setSending(true);
    const r = await escalate(c.id, reason);
    setSending(false);
    if (!r.ok) return toast('bad', r.error);
    setOpen(false);
    setReason('');
    toast('ok', 'Added to the escalation queue.');
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast('ok', 'Letter copied to clipboard.');
    } catch {
      toast('bad', 'Clipboard is blocked. Select the text and copy it manually.');
    }
  }

  return (
    <div className="card">
      <SectionTitle right={c.escalations.length > 0 && <span className="text-[12px] text-bad">Level {c.escalations.length}</span>}>Escalation</SectionTitle>
      <div className="p-5 space-y-3">
        {c.escalations.length ? (
          <ol className="space-y-2">{c.escalations.map((e) => (
            <li key={e.id} className="text-[12.5px] border-l-2 border-bad pl-3"><div className="font-medium">Level {e.level} · {fmtDate(e.at)}</div><div className="text-ink-3">{e.reason}</div><div className="text-ink-4">{displayName(e.byUserId, user, data.users)}</div></li>
          ))}</ol>
        ) : <p className="text-[13px] text-ink-3">This complaint qualifies for escalation{isOverdue(c) ? ' because it is overdue' : ' because the closure was not verified'}.</p>}
        <div className="flex flex-wrap gap-2">
          {perm.ok && <button className="btn-secondary" onClick={() => setOpen(true)} data-testid="escalate"><ArrowUpRight className="w-4 h-4" />Escalate</button>}
          <button className="btn-secondary" onClick={() => setLetter(true)}><FileText className="w-4 h-4" />Escalation letter</button>
        </div>
        {!perm.ok && eligible && user.role !== 'authority' && <p className="help">{perm.error}</p>}
        <p className="text-[11.5px] text-ink-4">Escalations are recorded in SABOOT only. Nothing is sent to any government office.</p>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={`Escalate ${c.id}`} footer={<><button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button><button className="btn-danger" onClick={go} disabled={sending}>{sending && <Spinner />}Escalate</button></>}>
        <label className="label" htmlFor="ereason">Reason</label>
        <textarea id="ereason" rows={3} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why does this need senior attention?" />
      </Modal>
      <Modal open={letter} onClose={() => setLetter(false)} title="Escalation letter" width="max-w-2xl" footer={<><button className="btn-secondary" onClick={() => setLetter(false)}>Close</button><button className="btn-primary" onClick={copy}><Copy className="w-4 h-4" />Copy letter</button></>}>
        <pre className="whitespace-pre-wrap text-[12.5px] font-mono bg-paper border border-line rounded-md p-4 leading-relaxed">{text}</pre>
      </Modal>
    </div>
  );
}

export default function ComplaintDetail() {
  const { id } = useParams();
  const data = useStore((s) => s.data)!;
  const user = useStore((s) => currentUser(s))!;
  const c = data.complaints.find((x) => x.id === id);
  if (!c)
    return (
      <div className="card card-pad text-center max-w-md mx-auto mt-10">
        <h1 className="text-[17px] font-semibold">Complaint not found</h1>
        <p className="text-ink-3 mt-1">No complaint with ID <span className="mono">{id}</span> exists, or it is outside the records you can view.</p>
        <Link to="/app" className="btn-secondary mt-5">Back to dashboard</Link>
      </div>
    );
  const ev = latestEvidence(c);
  const overdue = isOverdue(c);
  const reporter = c.anonymous && user.role !== 'admin' && c.reporterId !== user.id ? 'Anonymous community member' : displayName(c.reporterId, user, data.users);

  return (
    <>
      <Link to={user.role === 'authority' ? '/app/queue' : '/app/complaints'} className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink mb-4"><ArrowLeft className="w-4 h-4" />Back</Link>
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap"><span className="mono text-ink-3">{c.id}</span><span className="text-ink-4">·</span><span className="text-[12px] text-ink-3">{c.category}</span>{c.demo && <DemoTag />}</div>
          <h1 className="text-[22px] font-semibold leading-tight mt-1.5">{c.title}</h1>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[13px] text-ink-3">
            <span className="inline-flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />{c.landmark ? `${c.landmark}, ` : ''}{c.area}{c.district && c.district !== c.area ? `, ${c.district}` : ''}</span>
            {c.latitude != null && c.longitude != null && (
              <a className="inline-flex items-center gap-1.5 link" href={`https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=18/${c.latitude}/${c.longitude}`} target="_blank" rel="noopener noreferrer" data-testid="coords-link">
                <span className="mono">{c.latitude.toFixed(5)}, {c.longitude.toFixed(5)}</span>{c.locationAccuracy != null && <span className="text-ink-4">±{c.locationAccuracy} m</span>}
              </a>
            )}
            <span className="inline-flex items-center gap-1.5"><Hammer className="w-3.5 h-3.5" />{c.department}</span>
            <span className={cx('inline-flex items-center gap-1.5', overdue && 'text-bad')}><Clock className="w-3.5 h-3.5" />{overdue ? 'Overdue since ' : 'Due '}{fmtDate(new Date(dueAt(c)).toISOString(), true)}</span>
          </div>
        </div>
        <StatusBadge status={c.status} />
      </div>

      <div className="grid lg:grid-cols-[1fr_380px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <div className="card card-pad">
            <div className="eyebrow mb-2">Report</div>
            <p className="text-[14px]">{c.description}</p>
            <div className="grid sm:grid-cols-3 gap-3 mt-4 text-[12.5px]">
              <div><div className="text-ink-3">Reported by</div><div>{reporter}</div></div>
              <div><div className="text-ink-3">Observed</div><div>{fmtDate(c.observedAt, true)}</div></div>
              <div><div className="text-ink-3">Submitted</div><div>{fmtDate(c.createdAt, true)}</div></div>
            </div>
          </div>
          <LocationView c={c} />
          <EvidencePanel complaint={c} evidence={ev} photos={data.photos} />
          <div className="card">
            <SectionTitle>Timeline</SectionTitle>
            <ol className="p-5">
              {c.timeline.map((t, i) => (
                <li key={t.id} className="relative pl-6 pb-5 last:pb-0">
                  {i < c.timeline.length - 1 && <span className="absolute left-[5px] top-3 bottom-0 w-px bg-line-2" />}
                  <span className={cx('absolute left-0 top-1.5 w-[11px] h-[11px] rounded-full border-2 bg-white', i === c.timeline.length - 1 ? 'border-accent' : 'border-ink-4')} />
                  <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
                    {t.from ? <><span className="text-ink-3">{STATUS_META[t.from].label}</span><span className="text-ink-4">→</span></> : null}
                    <span className="font-medium">{STATUS_META[t.to].label}</span>
                  </div>
                  <div className="text-[12.5px] text-ink-2 mt-0.5">{t.note}</div>
                  <div className="text-[12px] text-ink-4 mt-0.5">{displayName(t.byUserId, user, data.users)} · {fmtDate(t.at, true)} · {relTime(t.at)}</div>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="space-y-5 lg:sticky lg:top-20">
          {user.role === 'authority' && <AuthorityActions c={c} user={user} />}
          <ModerationCard c={c} user={user} />
          <VerificationPanel complaint={c} verifications={data.verifications} viewer={user} users={data.users} />
          <CaseEvidenceCard c={c} user={user} />
          <Escalation c={c} user={user} />
        </div>
      </div>
    </>
  );
}
