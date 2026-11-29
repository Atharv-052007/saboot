import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { vVote } from './lib/validators';
import { computeVerdict, VOTES_REQUIRED } from './lib/verificationEngine';
import { assertCanVerifyScope, audit, complaintByCode, fail, latestEvidence, rateLimit, requireRole, transition } from './lib/permissions';
import type { Verification } from '../src/types';
import { awardXp } from './lib/xp';
import { assertNotRestricted } from './lib/abuse';

/**
 * Records one independent verification and recomputes the verdict atomically.
 * Convex mutations are serializable transactions, so concurrent votes on the same
 * evidence cannot both pass the one-vote and two-vote limits.
 */
export const submit = mutation({
  args: { code: v.string(), vote: vVote, comment: v.string() },
  handler: async (ctx, a) => {
    const u = await requireRole(ctx, ['community'], 'Only community members can verify repairs. Admin and department accounts cannot vote; sign in with a community account to verify.');
    await assertNotRestricted(ctx, u._id, 'submit verification votes');
    const c = await complaintByCode(ctx, a.code);
    assertCanVerifyScope(u, c);
    const ev = await latestEvidence(ctx, c._id);
    if (!ev || c.status !== 'PENDING_VERIFICATION') fail('This complaint is not awaiting community verification.');
    if (c.reporterId === u._id) fail('You reported this complaint, so your verification would not be independent.');
    if (ev.submittedBy === u._id) fail('You submitted this repair evidence and cannot verify it.');
    const mine = await ctx.db.query('verifications').withIndex('by_evidence_verifier', (q) => q.eq('evidenceId', ev._id).eq('verifierId', u._id)).first();
    if (mine) fail('You have already verified this repair. Each person gets one vote.');
    const round = await ctx.db.query('verifications').withIndex('by_evidence', (q) => q.eq('evidenceId', ev._id)).collect();
    if (round.length >= VOTES_REQUIRED) fail('This repair already has the required independent verifications.');
    await rateLimit(ctx, `vote:${u._id}`, 30, 3600_000);

    const now = Date.now();
    const explanation = a.comment.trim().slice(0, 400);
    const vid = await ctx.db.insert('verifications', { complaintId: c._id, evidenceId: ev._id, verifierId: u._id, verdict: a.vote, explanation, at: now });
    await audit(ctx, { actorId: u._id, action: 'verification_submitted', complaintId: c._id, note: `Independent verification: ${a.vote === 'FIXED' ? 'fixed' : 'not fixed'}.`, at: now });

    const votes: Verification[] = [...round.map((r) => ({ id: r._id, vote: r.verdict })), { id: vid, vote: a.vote }].map((x) => ({
      id: x.id, complaintId: c.code, evidenceId: ev._id, userId: '', vote: x.vote, comment: '', at: '',
    }));
    const verdict = computeVerdict(ev.checks, votes);
    if (verdict.status !== c.status)
      await transition(ctx, c, verdict.status, 'system', `Verdict: ${verdict.reason}`, verdict.status === 'VERIFIED_FIXED' ? { verifiedAt: now } : {});
    // Equal XP for Fixed and Not fixed, so the vote itself is never incentivised.
    // Real accounts verifying demonstration records earn no XP, so demo data cannot be farmed.
    if (!c.demo || u.isDemo)
      await awardXp(ctx, { userId: u._id, key: `verify:${ev._id}:${u._id}`, activity: 'verification', reason: `Independent verification of ${c.code} (round ${ev.round}).`, complaint: c, actorId: 'system', at: now });
    // The repair bonus follows only the engine's Verified Fixed verdict, never Disputed or Not verified.
    if (verdict.status === 'VERIFIED_FIXED')
      await awardXp(ctx, { userId: c.reporterId, key: `fixed:${c._id}`, activity: 'repair_verified', reason: `${c.code} was independently verified as fixed.`, complaint: c, actorId: 'system', at: now });
    return verdict.status;
  },
});
