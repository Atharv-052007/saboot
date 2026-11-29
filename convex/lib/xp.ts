/**
 * XP is derived from records on every read instead of being stored as a counter, so the same
 * activity can never earn XP twice and deleting or reversing a record removes its XP.
 *
 * Eligible activities (direction of a vote never matters):
 * - REPORT_ACCEPTED   a report the responsible department accepted (moved past Reported)
 * - REPORT_VERIFIED   a report whose repair was independently verified as fixed
 * - VERIFICATION      a vote cast in a verification round that reached its required votes
 * - Admin adjustments, each with a recorded reason
 */
import type { QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { VOTES_REQUIRED } from './verificationEngine';

export const XP_RULES = { REPORT_ACCEPTED: 20, REPORT_VERIFIED: 30, VERIFICATION: 15 } as const;

const MAX_ROWS = 1000;

export interface XpSummary {
  total: number;
  /** total minus XP charged by rewards configured to deduct XP. */
  balance: number;
  charged: number;
  breakdown: { key: string; label: string; count: number; xp: number }[];
  /** Redemption is blocked when the account is on hold or suspended. */
  eligible: boolean;
  holdReason: string | null;
}

export async function computeXp(ctx: QueryCtx, user: Doc<'users'>): Promise<XpSummary> {
  const uid = user._id;
  const reports = await ctx.db.query('complaints').withIndex('by_reporter', (q) => q.eq('reporterId', uid)).take(MAX_ROWS);
  const accepted = reports.filter((c) => c.status !== 'REPORTED').length;
  const verified = reports.filter((c) => c.status === 'VERIFIED_FIXED').length;

  const votes = await ctx.db.query('verifications').withIndex('by_verifier', (q) => q.eq('verifierId', uid)).take(MAX_ROWS);
  let concluded = 0;
  const roundSize = new Map<Id<'evidence'>, number>();
  for (const v of votes) {
    if (!roundSize.has(v.evidenceId))
      roundSize.set(v.evidenceId, (await ctx.db.query('verifications').withIndex('by_evidence', (q) => q.eq('evidenceId', v.evidenceId)).take(VOTES_REQUIRED + 1)).length);
    if (roundSize.get(v.evidenceId)! >= VOTES_REQUIRED) concluded++;
  }

  const adj = await ctx.db.query('xpAdjustments').withIndex('by_user', (q) => q.eq('userId', uid)).take(MAX_ROWS);
  const adjXp = adj.reduce((s, a) => s + a.amount, 0);

  const breakdown = [
    { key: 'accepted', label: 'Reports accepted by a department', count: accepted, xp: accepted * XP_RULES.REPORT_ACCEPTED },
    { key: 'verified', label: 'Your reports verified as fixed', count: verified, xp: verified * XP_RULES.REPORT_VERIFIED },
    { key: 'verification', label: 'Completed independent verifications', count: concluded, xp: concluded * XP_RULES.VERIFICATION },
  ];
  if (adj.length) breakdown.push({ key: 'adjustment', label: 'Admin adjustments', count: adj.length, xp: adjXp });
  const total = Math.max(0, breakdown.reduce((s, b) => s + b.xp, 0));

  const claims = await ctx.db.query('redemptions').withIndex('by_user', (q) => q.eq('userId', uid)).take(MAX_ROWS);
  const charged = claims.filter((r) => r.status !== 'rejected').reduce((s, r) => s + r.xpCharged, 0);

  const holdReason = user.accountStatus === 'suspended' ? 'Account suspended.' : user.rewardsHold ? user.rewardsHoldReason || 'Account under review.' : null;
  return { total, balance: Math.max(0, total - charged), charged, breakdown, eligible: !holdReason, holdReason };
}
