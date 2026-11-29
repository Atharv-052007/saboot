/**
 * XP engine. XP is credited only by backend code paths that have already verified the underlying
 * activity, and only into the append-only `xpEvents` ledger. Each event carries a unique key, so
 * repeating an action, retrying a mutation or re-running a backfill can never credit it twice.
 * No public function accepts an XP amount from the client except the audited admin adjustment.
 */
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { levelFor, LEVELS } from '../../src/data/levels';

export const XP_RULES = {
  COMPLAINT_GENUINE: 50,
  EVIDENCE_ACCEPTED: 20,
  VERIFICATION: 15,
  EXPLANATION_HELPFUL: 10,
  REPAIR_VERIFIED: 30,
  DISPUTE_EVIDENCE: 15,
} as const;

export type XpActivity = Doc<'xpEvents'>['activity'];

export const ACTIVITY_LABEL: Record<XpActivity, string> = {
  complaint_genuine: 'Complaint approved as genuine',
  evidence_accepted: 'Photo and location evidence accepted',
  verification: 'Independent verification completed',
  explanation_helpful: 'Helpful explanation accepted',
  repair_verified: 'Your complaint was verified as fixed',
  dispute_evidence: 'Evidence accepted in a disputed case',
  adjustment: 'Admin adjustment',
};

/** Wallet categories shown to members. */
const CATEGORY: Record<XpActivity, 'reports' | 'evidence' | 'verifications' | 'repairs' | 'adjustments'> = {
  complaint_genuine: 'reports',
  evidence_accepted: 'evidence',
  dispute_evidence: 'evidence',
  verification: 'verifications',
  explanation_helpful: 'verifications',
  repair_verified: 'repairs',
  adjustment: 'adjustments',
};

export const ACHIEVEMENTS = [
  { id: 'first_report', name: 'First Report', desc: 'First complaint approved as genuine.' },
  { id: 'first_verification', name: 'First Verification', desc: 'First independent verification completed.' },
  { id: 'first_fix', name: 'First Verified Fix', desc: 'First of your complaints verified as fixed.' },
  { id: 'watcher', name: 'Community Watcher', desc: '10 independent verifications completed.' },
  { id: 'evidence', name: 'Evidence Contributor', desc: '5 evidence contributions accepted.' },
  { id: 'helpful', name: 'Helpful Citizen', desc: '10 helpful contributions accepted.' },
  { id: 'champion', name: 'Community Champion', desc: 'Reached 1500 XP.' },
  { id: 'elite', name: 'Elite Guardian', desc: 'Reached 3000 XP.' },
] as const;

const MAX_ROWS = 5000;

interface Ledger {
  total: number;
  /** Net count per activity (credits minus reversals). */
  counts: Record<XpActivity, number>;
  rows: Doc<'xpEvents'>[];
}

async function ledger(ctx: QueryCtx, userId: Id<'users'>): Promise<Ledger> {
  const rows = await ctx.db.query('xpEvents').withIndex('by_user', (q) => q.eq('userId', userId)).take(MAX_ROWS);
  const counts = Object.fromEntries(Object.keys(ACTIVITY_LABEL).map((k) => [k, 0])) as Record<XpActivity, number>;
  let total = 0;
  for (const r of rows) {
    total += r.xp;
    if (r.activity !== 'adjustment') counts[r.activity] += r.reversalOf ? -1 : 1;
  }
  return { total: Math.max(0, total), counts, rows };
}

function unlocked(l: Pick<Ledger, 'total' | 'counts'>): Set<string> {
  const c = l.counts;
  const s = new Set<string>();
  if (c.complaint_genuine >= 1) s.add('first_report');
  if (c.verification >= 1) s.add('first_verification');
  if (c.repair_verified >= 1) s.add('first_fix');
  if (c.verification >= 10) s.add('watcher');
  if (c.evidence_accepted + c.dispute_evidence >= 5) s.add('evidence');
  if (c.explanation_helpful + c.dispute_evidence + c.evidence_accepted >= 10) s.add('helpful');
  if (l.total >= 1500) s.add('champion');
  if (l.total >= 3000) s.add('elite');
  return s;
}

async function notify(ctx: MutationCtx, userId: Id<'users'>, kind: Doc<'notifications'>['kind'], title: string, body: string) {
  await ctx.db.insert('notifications', { userId, kind, title, body, read: false, at: Date.now() });
}

/** Emits level-up, milestone and achievement notifications for a change in XP. */
async function announce(ctx: MutationCtx, userId: Id<'users'>, before: Ledger, after: Pick<Ledger, 'total' | 'counts'>) {
  const lb = levelFor(before.total);
  const la = levelFor(after.total);
  if (la.index > lb.index) await notify(ctx, userId, 'level', `You reached ${la.name}`, `You now have ${after.total} XP. Levels recognise your contribution; they are separate from reward redemption.`);
  // Milestones come from the configured rewards catalogue, the single source of truth for thresholds.
  for (const r of await ctx.db.query('rewards').withIndex('by_sort').take(100)) {
    if (before.total < r.xpRequired && after.total >= r.xpRequired)
      await notify(ctx, userId, 'milestone', `${r.milestone} milestone reached`, r.active ? `${r.name} is now unlocked. Open Rewards to request it${r.automatic ? '' : '; an admin reviews every request'}.` : `${r.name} is not configured yet. You will be able to request it once an admin makes it available.`);
  }
  const was = unlocked(before);
  for (const a of ACHIEVEMENTS) if (!was.has(a.id) && unlocked(after).has(a.id)) await notify(ctx, userId, 'achievement', `Achievement unlocked: ${a.name}`, a.desc);
}

export interface Award {
  userId: Id<'users'>;
  key: string;
  activity: Exclude<XpActivity, 'adjustment'>;
  reason: string;
  complaint?: Doc<'complaints'> | null;
  actorId: Id<'users'> | 'system';
  at?: number;
  /** Suppress notifications (used by backfills of historical activity). */
  silent?: boolean;
}

const AMOUNT: Record<Award['activity'], number> = {
  complaint_genuine: XP_RULES.COMPLAINT_GENUINE,
  evidence_accepted: XP_RULES.EVIDENCE_ACCEPTED,
  verification: XP_RULES.VERIFICATION,
  explanation_helpful: XP_RULES.EXPLANATION_HELPFUL,
  repair_verified: XP_RULES.REPAIR_VERIFIED,
  dispute_evidence: XP_RULES.DISPUTE_EVIDENCE,
};

/**
 * Credits XP for a verified activity. Returns false when the event was already credited or the
 * recipient is not an active community member (authority and admin accounts earn no community XP).
 */
export async function awardXp(ctx: MutationCtx, a: Award): Promise<boolean> {
  if (await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', a.key)).first()) return false;
  const u = await ctx.db.get(a.userId);
  if (!u || (u.role ?? 'community') !== 'community' || u.accountStatus === 'suspended') return false;
  // Suspended members earn no XP. The event is not recorded, so nothing is credited retroactively.
  const now = Date.now();
  const sanctions = await ctx.db.query('sanctions').withIndex('by_user', (q) => q.eq('userId', a.userId)).collect();
  if (sanctions.some((s) => s.status === 'active' && s.kind !== 'warning' && (s.endsAt === undefined || s.endsAt > now))) return false;
  const before = await ledger(ctx, a.userId);
  const xp = AMOUNT[a.activity];
  await ctx.db.insert('xpEvents', {
    userId: a.userId, key: a.key, activity: a.activity, xp, reason: a.reason, complaintId: a.complaint?._id, complaintCode: a.complaint?.code,
    actorId: a.actorId, at: a.at ?? Date.now(),
  });
  if (!a.silent) {
    const counts = { ...before.counts, [a.activity]: before.counts[a.activity] + 1 };
    await announce(ctx, a.userId, before, { total: before.total + xp, counts });
  }
  return true;
}

/** Records a correction as a separate negative entry; the original credit is never edited. */
export async function reverseXp(ctx: MutationCtx, key: string, reason: string, actorId: Id<'users'> | 'system'): Promise<boolean> {
  const orig = await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', key)).first();
  if (!orig || orig.reversalOf) return false;
  const rkey = `reverse:${key}`;
  if (await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', rkey)).first()) return false;
  await ctx.db.insert('xpEvents', {
    userId: orig.userId, key: rkey, activity: orig.activity, xp: -orig.xp, reason, complaintId: orig.complaintId, complaintCode: orig.complaintCode,
    actorId, reversalOf: orig._id, at: Date.now(),
  });
  return true;
}

/** Re-credits an activity after a reversal, using a fresh key so history stays readable. */
export async function reawardKey(ctx: QueryCtx, key: string) {
  const rows = await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', key)).first();
  if (!rows) return key;
  let n = 2;
  while (await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', `${key}#${n}`)).first()) n++;
  // Only re-credit when every earlier credit has been reversed.
  for (let i = 1; i < n; i++) {
    const k = i === 1 ? key : `${key}#${i}`;
    if (!(await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', `reverse:${k}`)).first())) return null;
  }
  return `${key}#${n}`;
}

/** Admin adjustment: the only path that takes an amount, and it always carries a reason. */
export async function adjustXpEntry(ctx: MutationCtx, userId: Id<'users'>, amount: number, reason: string, adminId: Id<'users'>, key: string) {
  const before = await ledger(ctx, userId);
  await ctx.db.insert('xpEvents', { userId, key, activity: 'adjustment', xp: amount, reason, actorId: adminId, at: Date.now() });
  await announce(ctx, userId, before, { total: Math.max(0, before.total + amount), counts: before.counts });
}

export interface XpSummary {
  total: number;
  balance: number;
  charged: number;
  month: number;
  breakdown: { key: string; label: string; count: number; xp: number }[];
  level: ReturnType<typeof levelFor>;
  achievements: { id: string; name: string; desc: string; unlocked: boolean }[];
  eligible: boolean;
  holdReason: string | null;
}

export async function computeXp(ctx: QueryCtx, user: Doc<'users'>): Promise<XpSummary> {
  const l = await ledger(ctx, user._id);
  const now = new Date();
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const cat = { reports: 0, evidence: 0, verifications: 0, repairs: 0, adjustments: 0 };
  const catCount = { reports: 0, evidence: 0, verifications: 0, repairs: 0, adjustments: 0 };
  let month = 0;
  for (const r of l.rows) {
    const c = CATEGORY[r.activity];
    cat[c] += r.xp;
    catCount[c] += r.reversalOf ? -1 : 1;
    if (r.at >= monthStart) month += r.xp;
  }
  const breakdown = [
    { key: 'reports', label: 'Reports approved as genuine', count: catCount.reports, xp: cat.reports },
    { key: 'evidence', label: 'Evidence contributions', count: catCount.evidence, xp: cat.evidence },
    { key: 'verifications', label: 'Verifications and explanations', count: catCount.verifications, xp: cat.verifications },
    { key: 'repairs', label: 'Your complaints verified as fixed', count: catCount.repairs, xp: cat.repairs },
  ];
  if (catCount.adjustments) breakdown.push({ key: 'adjustments', label: 'Admin adjustments', count: catCount.adjustments, xp: cat.adjustments });

  const claims = await ctx.db.query('redemptions').withIndex('by_user', (q) => q.eq('userId', user._id)).take(1000);
  const charged = claims.filter((r) => r.status !== 'rejected').reduce((s, r) => s + r.xpCharged, 0);
  const got = unlocked(l);
  const nowMs = Date.now();
  const suspended = (await ctx.db.query('sanctions').withIndex('by_user', (q) => q.eq('userId', user._id)).collect()).find((s) => s.status === 'active' && s.kind !== 'warning' && (s.endsAt === undefined || s.endsAt > nowMs));
  const holdReason = user.accountStatus === 'suspended' ? 'Account suspended.' : suspended ? `Suspended${suspended.endsAt ? ` until ${new Date(suspended.endsAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}` : ' pending review'}: redemptions are paused.` : user.rewardsHold ? user.rewardsHoldReason || 'Account under review.' : null;
  return {
    total: l.total, balance: Math.max(0, l.total - charged), charged, month, breakdown, level: levelFor(l.total),
    achievements: ACHIEVEMENTS.map((a) => ({ ...a, unlocked: got.has(a.id) })), eligible: !holdReason, holdReason,
  };
}

export async function transactions(ctx: QueryCtx, userId: Id<'users'>, limit = 200) {
  const rows = await ctx.db.query('xpEvents').withIndex('by_user', (q) => q.eq('userId', userId)).order('desc').take(limit);
  return rows.map((r) => ({
    id: r._id, activity: r.activity, label: r.reversalOf ? `Reversed: ${ACTIVITY_LABEL[r.activity]}` : ACTIVITY_LABEL[r.activity],
    xp: r.xp, at: r.at, complaintCode: r.complaintCode ?? null, reason: r.reason, reversal: !!r.reversalOf,
  }));
}

export { LEVELS };
