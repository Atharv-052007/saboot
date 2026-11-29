/** Recomputes XP events for historical records. Safe to re-run: every event key is unique. */
import type { MutationCtx } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';
import { awardXp } from './xp';
import { VOTES_REQUIRED } from './verificationEngine';

export async function backfillComplaint(ctx: MutationCtx, c: Doc<'complaints'>) {
  let n = 0;
  if (c.moderation === 'genuine') {
    if (await awardXp(ctx, { userId: c.reporterId, key: `genuine:${c._id}`, activity: 'complaint_genuine', reason: `${c.code} was approved as a genuine complaint.`, complaint: c, actorId: 'system', at: c.moderatedAt, silent: true })) n++;
    if (c.evidenceAccepted && (await awardXp(ctx, { userId: c.reporterId, key: `evidence:${c._id}`, activity: 'evidence_accepted', reason: `Photo and location evidence for ${c.code} was accepted.`, complaint: c, actorId: 'system', at: c.moderatedAt, silent: true }))) n++;
  }
  const votes = await ctx.db.query('verifications').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect();
  const evidence = new Map((await ctx.db.query('evidence').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect()).map((e) => [e._id, e]));
  for (const v of votes) {
    if (await awardXp(ctx, { userId: v.verifierId, key: `verify:${v.evidenceId}:${v.verifierId}`, activity: 'verification', reason: `Independent verification of ${c.code} (round ${evidence.get(v.evidenceId)?.round ?? 1}).`, complaint: c, actorId: 'system', at: v.at, silent: true })) n++;
    if (v.helpfulBy && (await awardXp(ctx, { userId: v.verifierId, key: `explanation:${v._id}`, activity: 'explanation_helpful', reason: `Your explanation on ${c.code} was accepted as helpful.`, complaint: c, actorId: v.helpfulBy, at: v.helpfulAt, silent: true }))) n++;
  }
  if (c.status === 'VERIFIED_FIXED' && votes.length >= VOTES_REQUIRED)
    if (await awardXp(ctx, { userId: c.reporterId, key: `fixed:${c._id}`, activity: 'repair_verified', reason: `${c.code} was independently verified as fixed.`, complaint: c, actorId: 'system', at: c.verifiedAt, silent: true })) n++;
  return n;
}
