import { useState } from 'react';
import { Check, Lock, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import type { Complaint, User, Verification, Vote } from '../../types';
import { canVerify, computeVerdict, latestEvidence, votesForRound, VERDICT_STATUSES, VOTES_REQUIRED } from '../../services/verification/verdict';
import { markExplanationHelpful, submitVerification } from '../../store';
import { CheckIcon, Modal, Notice, SectionTitle, VerdictStamp, useToast } from '../common/ui';
import { cx, fmtDate, STATUS_META } from '../../utils/format';

export function displayName(id: string, viewer: User, users: User[]) {
  if (id === viewer.id) return 'You';
  if (id === 'system') return 'SABOOT verdict engine';
  if (id === 'anonymous') return 'Anonymous community member';
  const u = users.find((x) => x.id === id);
  if (!u) return 'Unknown user';
  if (u.role !== 'community') return u.affiliation;
  return viewer.role === 'admin' ? u.name : 'Community member';
}

export function VerificationPanel({ complaint, verifications, viewer, users }: { complaint: Complaint; verifications: Verification[]; viewer: User; users: User[] }) {
  const toast = useToast();
  const ev = latestEvidence(complaint);
  const round = votesForRound(complaint, verifications);
  const verdict = ev ? computeVerdict(ev.checks, round) : null;
  const perm = canVerify(complaint, viewer, verifications);
  const [vote, setVote] = useState<Vote | null>(null);
  const [comment, setComment] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);

  async function markHelpful(id: string) {
    const r = await markExplanationHelpful(id);
    toast(r.ok ? 'ok' : 'bad', r.ok ? 'Explanation accepted. The verifier was credited.' : r.error);
  }

  async function send() {
    if (!vote || sending) return;
    setSending(true);
    const r = await submitVerification(complaint.id, vote, comment);
    setSending(false);
    setConfirm(false);
    if (!r.ok) { toast('bad', r.error); return; }
    setVote(null);
    setComment('');
    toast('ok', r.value === 'PENDING_VERIFICATION' ? 'Verification recorded. One more independent verification is needed.' : `Verification recorded. Verdict: ${STATUS_META[r.value].label}.`);
  }

  if (!ev || !verdict || !VERDICT_STATUSES.includes(complaint.status))
    return (
      <div className="card"><SectionTitle>Community verification</SectionTitle>
        <div className="p-5 text-[13px] text-ink-3">
          {ev ? 'The department has reopened work after the previous repair was not verified. A new verification round opens when fresh repair evidence is submitted.' : 'Verification opens after the department submits repair evidence.'} {VOTES_REQUIRED} independent community members must then inspect the site.
        </div>
      </div>
    );

  return (
    <div className="card" data-testid="verification-panel">
      <SectionTitle right={<span className="text-[12px] text-ink-3 tabular-nums">{round.length}/{VOTES_REQUIRED} verifications</span>}>Community verification</SectionTitle>
      <div className="p-5">
        <div className="flex items-start gap-4 flex-wrap">
          <VerdictStamp status={complaint.status} />
          <p className="flex-1 min-w-[200px] text-[13px] text-ink-2" data-testid="verdict-reason">{verdict.reason}</p>
        </div>
        <ul className="mt-4 space-y-1.5">
          {verdict.lines.map((l, i) => (
            <li key={i} className="flex items-start gap-2 text-[12.5px]"><CheckIcon r={l.kind} className="w-3.5 h-3.5 mt-[3px] shrink-0" /><span className="text-ink-2">{l.text}</span></li>
          ))}
        </ul>

        <div className="grid grid-cols-2 gap-2 mt-5">
          {Array.from({ length: VOTES_REQUIRED }).map((_, i) => {
            const v = round[i];
            return (
              <div key={i} className={cx('border rounded-md px-3 py-2.5 text-[12.5px]', v ? (v.vote === 'FIXED' ? 'border-ok/30 bg-ok-soft' : 'border-bad/30 bg-bad-soft') : 'border-dashed border-line-2')}>
                <div className="eyebrow !text-[10px]">Verifier {i + 1}</div>
                {v ? (
                  <>
                    <div className={cx('font-semibold mt-0.5 flex items-center gap-1', v.vote === 'FIXED' ? 'text-ok' : 'text-bad')}>{v.vote === 'FIXED' ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}{v.vote === 'FIXED' ? 'Fixed' : 'Not fixed'}</div>
                    <div className="text-ink-3 mt-0.5">{displayName(v.userId, viewer, users)} · {fmtDate(v.at)}</div>
                    {v.comment && <div className="text-ink-2 mt-1">"{v.comment}"</div>}
                    {v.helpful ? <div className="text-[11.5px] text-ok mt-1 font-medium">Accepted as helpful</div>
                      : viewer.role === 'admin' && v.comment.trim().length >= 10 && <button className="link text-[11.5px] mt-1" onClick={() => markHelpful(v.id)} data-testid="mark-helpful">Accept explanation as helpful</button>}
                  </>
                ) : <div className="text-ink-4 mt-0.5">Awaiting an independent member</div>}
              </div>
            );
          })}
        </div>

        <div className="mt-5">
          {perm.ok ? (
            <div className="border border-line rounded-md p-4 bg-paper">
              <div className="font-medium text-[13px]">Have you inspected this location?</div>
              <p className="text-[12px] text-ink-3 mt-0.5">Compare the repair photo with what you saw in person. You get one vote on this repair.</p>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button type="button" onClick={() => setVote('FIXED')} className={cx('btn h-10', vote === 'FIXED' ? 'bg-ok text-white border-ok' : 'bg-white border-line-2 hover:bg-ok-soft')} data-testid="vote-fixed"><ThumbsUp className="w-4 h-4" />Fixed</button>
                <button type="button" onClick={() => setVote('NOT_FIXED')} className={cx('btn h-10', vote === 'NOT_FIXED' ? 'bg-bad text-white border-bad' : 'bg-white border-line-2 hover:bg-bad-soft')} data-testid="vote-not-fixed"><ThumbsDown className="w-4 h-4" />Not fixed</button>
              </div>
              <textarea className="input mt-3" rows={2} maxLength={400} placeholder="Optional: what did you see?" value={comment} onChange={(e) => setComment(e.target.value)} />
              <button className="btn-primary w-full mt-3" disabled={!vote} onClick={() => setConfirm(true)} data-testid="vote-submit">Submit verification</button>
            </div>
          ) : complaint.status === 'PENDING_VERIFICATION' ? (
            <Notice icon={<Lock className="w-4 h-4" />}>{perm.error}</Notice>
          ) : null}
        </div>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirm your verification"
        footer={<><button className="btn-secondary" onClick={() => setConfirm(false)}>Cancel</button><button className={vote === 'FIXED' ? 'btn bg-ok text-white border-ok' : 'btn-danger'} onClick={send} disabled={sending} data-testid="vote-confirm">Record "{vote === 'FIXED' ? 'Fixed' : 'Not fixed'}"</button></>}>
        <p className="text-[13px]">You are stating that the problem in <span className="mono">{complaint.id}</span> is <b>{vote === 'FIXED' ? 'fixed' : 'not fixed'}</b>. Your vote cannot be changed afterwards and will be part of the public record.</p>
      </Modal>
    </div>
  );
}
