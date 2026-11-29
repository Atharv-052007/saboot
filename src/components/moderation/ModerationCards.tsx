import { useState } from 'react';
import { BadgeCheck, CircleSlash, FileSearch, ShieldQuestion, Sparkles } from 'lucide-react';
import type { Complaint, Photo, User } from '../../types';
import { moderateComplaint, reviewCaseEvidence, submitCaseEvidence, useStore, type ModerationDecision } from '../../store';
import { PhotoUpload } from '../evidence/PhotoUpload';
import { PhotoFrame } from '../evidence/EvidencePanel';
import { displayName } from '../verification/VerificationPanel';
import { Notice, SectionTitle, Spinner, useToast } from '../common/ui';
import { cx, fmtDate } from '../../utils/format';

const LABEL = {
  pending: 'Pending review', genuine: 'Genuine', duplicate: 'Duplicate', insufficient: 'Insufficient evidence',
  false: 'False / misleading (confirmed)', spam: 'Spam (confirmed)', rejected: 'Rejected',
} as const;
const BAD = new Set(['false', 'spam', 'rejected']);

/** Moderation status for everyone; decision controls for admins and the responsible department. */
export function ModerationCard({ c, user }: { c: Complaint; user: User }) {
  const toast = useToast();
  const status = c.moderation ?? 'pending';
  const canModerate = (user.role === 'admin' || (user.role === 'authority' && user.affiliation === c.department)) && c.reporterId !== user.id && !!user.isDemo === c.demo;
  const isAdmin = user.role === 'admin';
  const hasEvidence = !!c.beforePhotoId && c.latitude != null && c.longitude != null;
  const [useful, setUseful] = useState(hasEvidence);
  const [note, setNote] = useState('');
  const [dupOf, setDupOf] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmFake, setConfirmFake] = useState<'false' | 'spam' | null>(null);
  async function decide(d: ModerationDecision) {
    setBusy(true);
    const r = await moderateComplaint(c.id, d, d === 'genuine' && useful, note, d === 'duplicate' ? dupOf : undefined);
    setBusy(false);
    setConfirmFake(null);
    if (!r.ok) return toast('bad', r.error);
    setNote('');
    toast('ok', d === 'genuine' ? 'Marked genuine. The reporter has been credited.' : d === 'false' || d === 'spam' ? 'Fake report confirmed. The penalty policy was applied and the reporter notified.' : `Classified as ${LABEL[d].toLowerCase()}. No penalty applies.`);
  }
  const icon = status === 'genuine' ? <BadgeCheck className="w-4 h-4 text-ok" /> : BAD.has(status) ? <CircleSlash className="w-4 h-4 text-bad" /> : <ShieldQuestion className="w-4 h-4 text-ink-3" />;
  return (
    <div className="card" data-testid="moderation-card">
      <SectionTitle>Moderation</SectionTitle>
      <div className="p-5 space-y-3">
        <div className="flex items-center gap-2 text-[13px] font-medium" data-testid="moderation-status">{icon}{LABEL[status]}{c.duplicateOf && <span className="text-ink-3 font-normal">of {c.duplicateOf}</span>}</div>
        {status === 'genuine' && <p className="text-[12.5px] text-ink-3">{c.evidenceAccepted ? 'Photo and location evidence accepted.' : 'Evidence not separately accepted.'}</p>}
        {c.moderationNote && <p className="text-[12.5px] text-ink-3">Note: {c.moderationNote}</p>}
        {canModerate && !!c.reviewFlags?.length && (
          <Notice tone="warn">
            <p className="font-medium">Automated review signals</p>
            <ul className="list-disc pl-4 space-y-0.5" data-testid="review-flags">{c.reviewFlags.map((f) => <li key={f}>{f}</li>)}</ul>
            <p className="mt-1">Signals only flag a report for review. They are not evidence of misuse on their own.</p>
          </Notice>
        )}
        {canModerate && (
          <div className="border-t border-line pt-3 space-y-2.5">
            <label className={cx('flex items-center gap-2 text-[12.5px]', !hasEvidence && 'text-ink-4')}>
              <input type="checkbox" className="w-4 h-4 accent-[#1F4FFF]" checked={useful && hasEvidence} disabled={!hasEvidence} onChange={(e) => setUseful(e.target.checked)} data-testid="evidence-useful" />
              Photo and map location are useful evidence{!hasEvidence && ' (missing photo or pin)'}
            </label>
            <input className="input" placeholder="Reason (required for anything other than Genuine)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} data-testid="moderation-note" />
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-primary" disabled={busy} onClick={() => decide('genuine')} data-testid="mark-genuine">{busy && <Spinner />}Genuine</button>
              <button className="btn-secondary" disabled={busy} onClick={() => decide('insufficient')} data-testid="mark-insufficient">Insufficient evidence</button>
              <div className="col-span-2 flex gap-2">
                <input className="input flex-1" placeholder="Original code, e.g. SB-1002 (optional)" value={dupOf} maxLength={12} onChange={(e) => setDupOf(e.target.value)} />
                <button className="btn-secondary" disabled={busy} onClick={() => decide('duplicate')} data-testid="mark-duplicate">Duplicate</button>
              </div>
              <button className="btn-secondary col-span-2" disabled={busy} onClick={() => decide('rejected')} data-testid="mark-rejected">Reject (no penalty)</button>
            </div>
            {isAdmin ? (
              confirmFake ? (
                <div className="rounded-lg border border-bad/40 bg-bad/5 p-3 space-y-2" data-testid="confirm-fake">
                  <p className="text-[12.5px]">Confirm this report as <b>{confirmFake === 'spam' ? 'spam' : 'false or misleading'}</b>? This counts as an offence, reverses XP earned from it and applies the penalty policy. Use only with evidence of intentional misuse, not because it is unresolved, hard to verify or disputed.</p>
                  <div className="flex gap-2">
                    <button className="btn-secondary flex-1" onClick={() => setConfirmFake(null)}>Cancel</button>
                    <button className="btn-primary flex-1 !bg-bad" disabled={busy} onClick={() => decide(confirmFake)} data-testid="confirm-fake-submit">{busy && <Spinner />}Confirm offence</button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button className="btn-secondary flex-1 text-bad" disabled={busy} onClick={() => setConfirmFake('false')} data-testid="mark-false">False / misleading</button>
                  <button className="btn-secondary flex-1 text-bad" disabled={busy} onClick={() => setConfirmFake('spam')} data-testid="mark-spam">Spam</button>
                </div>
              )
            ) : <p className="text-[11.5px] text-ink-4">Only an admin moderator can confirm a report as false, misleading or spam.</p>}
            <p className="text-[11.5px] text-ink-4">Duplicate, insufficient evidence and rejected never penalise the reporter. XP is earned only after Genuine; changes are recorded as reversals.</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Additional evidence from residents while a closure is disputed or not verified. */
export function CaseEvidenceCard({ c, user }: { c: Complaint; user: User }) {
  const data = useStore((s) => s.data)!;
  const toast = useToast();
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<Record<string, string>>({});
  const items = c.caseEvidence ?? [];
  const open = c.status === 'DISPUTED' || c.status === 'NOT_VERIFIED';
  if (!open && !items.length) return null;
  const canSubmit = open && user.role === 'community' && !!user.isDemo === c.demo;
  const canReview = user.role === 'admin' && !!user.isDemo === c.demo;
  async function submit() {
    setBusy(true);
    const r = await submitCaseEvidence(c.id, note, photo);
    setBusy(false);
    if (!r.ok) return toast('bad', r.error);
    setNote('');
    setPhoto(null);
    toast('ok', 'Evidence submitted for moderator review.');
  }
  async function decide(id: string, accept: boolean) {
    const r = await reviewCaseEvidence(id, accept, review[id] ?? '');
    toast(r.ok ? 'ok' : 'bad', r.ok ? (accept ? 'Evidence accepted.' : 'Evidence not accepted.') : r.error);
  }
  return (
    <div className="card" data-testid="case-evidence">
      <SectionTitle right={<span className="text-[12px] text-ink-3">{items.length}</span>}>Case evidence</SectionTitle>
      <div className="p-5 space-y-4">
        {items.length ? (
          <ul className="space-y-3">{items.map((e) => (
            <li key={e.id} className="border border-line rounded-md p-3 text-[12.5px]">
              <div className="flex justify-between gap-2"><span className="text-ink-3">{displayName(e.userId, user, data.users)} · {fmtDate(e.at, true)}</span><span className={cx('font-semibold', e.status === 'accepted' ? 'text-ok' : e.status === 'rejected' ? 'text-bad' : 'text-warn')}>{e.status === 'pending' ? 'Under review' : e.status === 'accepted' ? 'Accepted' : 'Not accepted'}</span></div>
              <p className="mt-1.5 text-ink-2">{e.note}</p>
              {e.photoId && data.photos[e.photoId] && <PhotoFrame photo={data.photos[e.photoId]} label="Submitted photo" className="mt-2 [&_img]:max-h-40" />}
              {e.reviewNote && <p className="mt-1.5 text-ink-3">Moderator: {e.reviewNote}</p>}
              {canReview && e.status === 'pending' && (
                <div className="flex gap-2 mt-2.5">
                  <input className="input !h-8 text-[12.5px] flex-1" placeholder="Note (required to decline)" value={review[e.id] ?? ''} onChange={(ev) => setReview((r) => ({ ...r, [e.id]: ev.target.value }))} />
                  <button className="btn-primary btn-sm" onClick={() => decide(e.id, true)} data-testid="accept-case-evidence">Accept</button>
                  <button className="btn-secondary btn-sm" onClick={() => decide(e.id, false)}>Decline</button>
                </div>
              )}
            </li>
          ))}</ul>
        ) : <p className="text-[12.5px] text-ink-3 flex gap-2"><FileSearch className="w-4 h-4 shrink-0" />No additional evidence yet. Residents who have seen the site can help settle this closure.</p>}
        {canSubmit && (
          <div className="border-t border-line pt-4 space-y-2.5">
            <label className="label" htmlFor="cenote">What did you observe at the site?</label>
            <textarea id="cenote" rows={3} className="input" maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Describe the current condition, when you visited and what you saw." />
            <PhotoUpload label="Photo (optional)" value={photo} onChange={setPhoto} uploadedBy={user.id} />
            <button className="btn-primary w-full" disabled={busy || note.trim().length < 20} onClick={submit} data-testid="submit-case-evidence">{busy && <Spinner />}Submit evidence</button>
            <Notice icon={<Sparkles className="w-4 h-4" />}><span className="text-[12px]">Accepted evidence earns XP once per complaint. It does not change the verdict by itself.</span></Notice>
          </div>
        )}
      </div>
    </div>
  );
}
