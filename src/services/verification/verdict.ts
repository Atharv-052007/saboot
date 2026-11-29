import type { Complaint, EvidenceCheck, Result, Status, User, VerdictResult, Verification } from '../../types';

export const VOTES_REQUIRED = 2;

/** Statuses during which community verification is meaningful. */
export const VERDICT_STATUSES: Status[] = ['PENDING_VERIFICATION', 'VERIFIED_FIXED', 'NOT_VERIFIED', 'DISPUTED'];

export function latestEvidence(c: Complaint) {
  return c.evidence.length ? c.evidence[c.evidence.length - 1] : null;
}

export function votesForRound(c: Complaint, all: Verification[]): Verification[] {
  const ev = latestEvidence(c);
  if (!ev) return [];
  return all.filter((v) => v.complaintId === c.id && v.evidenceId === ev.id);
}

/**
 * Decides whether `user` may submit an independent verification.
 * Every rule here is enforced again inside the store action, so the UI cannot bypass it.
 */
export function canVerify(c: Complaint, user: User | null, all: Verification[]): Result {
  if (!user) return { ok: false, error: 'Sign in as a community member to verify.' };
  if (user.role !== 'community') return { ok: false, error: `Only community members can verify repairs. ${user.role === 'admin' ? 'Admin accounts moderate' : 'Department accounts submit repairs'} but cannot vote; sign in with a community account to verify.` };
  // Mirrors the server: demo identities (public password) can never vote on real complaints.
  if (user.isDemo && !c.demo) return { ok: false, error: 'Demo accounts cannot verify real complaints. Sign in with your own community account.' };
  const ev = latestEvidence(c);
  if (!ev || c.status !== 'PENDING_VERIFICATION') return { ok: false, error: 'This complaint is not awaiting community verification.' };
  if (c.reporterId === user.id) return { ok: false, error: 'You reported this complaint, so your verification would not be independent.' };
  if (ev.submittedBy === user.id) return { ok: false, error: 'You submitted this repair evidence and cannot verify it.' };
  const round = votesForRound(c, all);
  if (round.some((v) => v.userId === user.id)) return { ok: false, error: 'You have already verified this repair. Each person gets one vote.' };
  if (round.length >= VOTES_REQUIRED) return { ok: false, error: 'This repair already has the required independent verifications.' };
  return { ok: true, value: undefined };
}

/**
 * Pure verdict function: the single source of truth.
 * Evidence flags are supportive: a FAIL never rejects a repair on its own,
 * but it prevents a Verified Fixed verdict.
 */
export function computeVerdict(checks: EvidenceCheck[], votes: Verification[]): VerdictResult {
  const fixed = votes.filter((v) => v.vote === 'FIXED').length;
  const notFixed = votes.filter((v) => v.vote === 'NOT_FIXED').length;
  const flagged = checks.filter((c) => c.result === 'FAIL');
  const lines: VerdictResult['lines'] = checks.map((c) => ({ kind: c.result, text: `${c.label}: ${c.detail}` }));
  lines.push({ kind: 'INFO', text: `Independent verifications: ${fixed} fixed, ${notFixed} not fixed (${VOTES_REQUIRED} required)` });

  const base = { fixed, notFixed, lines };
  if (fixed >= 1 && notFixed >= 1)
    return { ...base, status: 'DISPUTED', rule: 'R1', reason: 'The two independent verifiers disagree about whether the repair was done.' };
  if (notFixed >= VOTES_REQUIRED)
    return { ...base, status: 'NOT_VERIFIED', rule: 'R2', reason: 'Two independent community members reported that the problem is not fixed.' };
  if (fixed >= VOTES_REQUIRED && flagged.length > 0)
    return {
      ...base,
      status: 'DISPUTED',
      rule: 'R3',
      reason: `Two members said fixed, but the repair photo was flagged (${flagged.map((f) => f.label.toLowerCase()).join(', ')}). The evidence and the community disagree, so the closure cannot be verified automatically.`,
    };
  if (fixed >= VOTES_REQUIRED)
    return { ...base, status: 'VERIFIED_FIXED', rule: 'R4', reason: 'Two independent community members confirmed the repair, and no evidence check failed.' };
  const remaining = VOTES_REQUIRED - votes.length;
  return {
    ...base,
    status: 'PENDING_VERIFICATION',
    rule: 'R5',
    reason: `Waiting for ${remaining} more independent verification${remaining === 1 ? '' : 's'}. A single vote never closes a complaint.${flagged.length ? ' Note: the repair photo was flagged, so it cannot become Verified Fixed.' : ''}`,
  };
}

/** Allowed manual transitions for the authority. Verdict statuses are never manual. */
export const AUTHORITY_TRANSITIONS: Partial<Record<Status, Status[]>> = {
  REPORTED: ['ASSIGNED'],
  ASSIGNED: ['IN_PROGRESS'],
  NOT_VERIFIED: ['IN_PROGRESS'],
  DISPUTED: ['IN_PROGRESS'],
};

export function canSubmitEvidence(c: Complaint, user: User | null): Result {
  if (!user || user.role !== 'authority') return { ok: false, error: 'Only the authority can submit repair evidence.' };
  if (c.status !== 'IN_PROGRESS') return { ok: false, error: 'Mark the work as In Progress before submitting repair evidence.' };
  return { ok: true, value: undefined };
}

export function dueAt(c: Complaint): number {
  return new Date(c.assignedAt ?? c.createdAt).getTime() + c.slaHours * 3600_000;
}

export function isOverdue(c: Complaint, now = Date.now()): boolean {
  return ['REPORTED', 'ASSIGNED', 'IN_PROGRESS'].includes(c.status) && now > dueAt(c);
}

export function isUnresolved(s: Status) {
  return s !== 'VERIFIED_FIXED';
}

export function canEscalate(c: Complaint, user: User | null, now = Date.now()): Result {
  if (!user) return { ok: false, error: 'Sign in to escalate.' };
  if (user.role === 'authority') return { ok: false, error: 'The responsible authority cannot escalate its own complaint.' };
  if (!(c.status === 'NOT_VERIFIED' || c.status === 'DISPUTED' || isOverdue(c, now)))
    return { ok: false, error: 'Only overdue, disputed or not-verified complaints can be escalated.' };
  if (c.escalations.some((e) => e.byUserId === user.id && now - new Date(e.at).getTime() < 24 * 3600_000))
    return { ok: false, error: 'You escalated this complaint in the last 24 hours.' };
  return { ok: true, value: undefined };
}
