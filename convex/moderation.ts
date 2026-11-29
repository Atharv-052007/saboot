import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { assertSameScope, audit, complaintByCode, fail, rateLimit, requireRole } from './lib/permissions';
import { awardXp, reawardKey, reverseXp } from './lib/xp';
import { assertNotRestricted, isFake, overturnOffence, recordOffence } from './lib/abuse';

const LABELS = { genuine: 'genuine', duplicate: 'a duplicate', insufficient: 'insufficient evidence', false: 'false or misleading', spam: 'spam', rejected: 'not genuine' } as const;

/**
 * Classifies a complaint. Moderators are admins or the responsible department; only admins can confirm a
 * complaint is false/misleading or spam, which is the only outcome that counts as an offence.
 * Duplicate, insufficient evidence and rejected never penalise the reporter.
 * XP is credited only for Genuine. Changing a decision records reversal entries.
 */
export const moderateComplaint = mutation({
  args: {
    code: v.string(),
    decision: v.union(v.literal('genuine'), v.literal('duplicate'), v.literal('insufficient'), v.literal('false'), v.literal('spam'), v.literal('rejected')),
    evidenceUseful: v.boolean(),
    note: v.string(),
    duplicateOf: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const u = await requireRole(ctx, ['admin', 'authority'], 'Only admins or the responsible department can moderate complaints.');
    const c = await complaintByCode(ctx, a.code);
    assertSameScope(u, c);
    if (u.role === 'authority' && c.department !== u.affiliation) fail(`This complaint belongs to ${c.department}.`);
    if (c.reporterId === u._id) fail('You cannot moderate your own complaint.');
    const fake = isFake(a.decision);
    if (fake && u.role !== 'admin') fail('Only an admin moderator can confirm that a report is false, misleading or spam.');
    if ((fake || isFake(c.moderation)) && u.role !== 'admin') fail('Only an admin can change a complaint confirmed as fake.');
    const note = a.note.trim().slice(0, 300);
    if (a.decision !== 'genuine' && note.length < 5) fail('Give a reason for this classification.');
    if (fake && note.length < 15) fail('Confirming a fake report penalises the reporter. Record the evidence of intentional misuse (at least 15 characters).');
    let duplicateOf: string | undefined;
    if (a.decision === 'duplicate' && a.duplicateOf?.trim()) {
      const orig = await complaintByCode(ctx, a.duplicateOf.trim().toUpperCase());
      if (orig._id === c._id) fail('A complaint cannot duplicate itself.');
      duplicateOf = orig.code;
    }
    const hasEvidence = !!c.beforePhotoId && c.latitude !== undefined && c.longitude !== undefined;
    if (a.decision === 'genuine' && a.evidenceUseful && !hasEvidence) fail('This complaint has no photo and map location to accept as evidence.');
    await rateLimit(ctx, `moderate:${u._id}`, 200, 3600_000);

    const now = Date.now();
    const prev = { moderation: c.moderation, evidenceAccepted: c.evidenceAccepted };
    const evidenceAccepted = a.decision === 'genuine' && a.evidenceUseful;
    await ctx.db.patch(c._id, { moderation: a.decision, moderatedBy: u._id, moderatedAt: now, moderationNote: note || undefined, evidenceAccepted, duplicateOf, updatedAt: now });
    await audit(ctx, { actorId: u._id, action: 'complaint_moderated', complaintId: c._id, note: `Classified as ${LABELS[a.decision]}${evidenceAccepted ? ', evidence accepted' : ''}${duplicateOf ? ` of ${duplicateOf}` : ''}${note ? `: ${note}` : ''}` });

    // Leaving a fake classification through re-moderation is an admin correction: undo the offence.
    if (isFake(prev.moderation) && !fake)
      for (const o of await ctx.db.query('offences').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect())
        if (o.status === 'active') await overturnOffence(ctx, o, u._id, `Reclassified as ${LABELS[a.decision]}: ${note || 'moderator correction'}`, false);
    const fresh = (await ctx.db.get(c._id))!;
    if (fake && !isFake(prev.moderation)) await recordOffence(ctx, fresh, a.decision as 'false' | 'spam', note, u._id, prev);
    for (const [base, activity, wanted, why] of [
      [`genuine:${c._id}`, 'complaint_genuine', a.decision === 'genuine', `${c.code} was approved as a genuine complaint.`],
      [`evidence:${c._id}`, 'evidence_accepted', evidenceAccepted, `Photo and location evidence for ${c.code} was accepted.`],
    ] as const) {
      const key = await reawardKey(ctx, base);
      const current = await activeKey(ctx, base);
      if (wanted && !current && key) await awardXp(ctx, { userId: c.reporterId, key, activity, reason: why, complaint: fresh, actorId: u._id });
      if (!wanted && current) await reverseXp(ctx, current, `Moderation changed: ${note || 'decision revised'}`, u._id);
    }
    return null;
  },
});

/** The most recent credit for a base key that has not been reversed, if any. */
async function activeKey(ctx: Parameters<typeof reawardKey>[0], base: string): Promise<string | null> {
  let found: string | null = null;
  for (let i = 1; i < 50; i++) {
    const k = i === 1 ? base : `${base}#${i}`;
    if (!(await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', k)).first())) break;
    found = (await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', `reverse:${k}`)).first()) ? null : k;
  }
  return found;
}

export const markExplanationHelpful = mutation({
  args: { verificationId: v.id('verifications') },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only moderators can accept explanations.');
    const vt = await ctx.db.get(a.verificationId);
    if (!vt) fail('Verification not found.');
    const c = await ctx.db.get(vt.complaintId);
    if (!c) fail('Complaint not found.');
    assertSameScope(admin, c);
    if (vt.helpfulBy) fail('This explanation was already accepted.');
    if (vt.explanation.trim().length < 10) fail('Only a written explanation of at least 10 characters can be accepted.');
    const now = Date.now();
    await ctx.db.patch(vt._id, { helpfulBy: admin._id, helpfulAt: now });
    await audit(ctx, { actorId: admin._id, action: 'explanation_accepted', complaintId: c._id, note: 'Verification explanation accepted as helpful.' });
    await awardXp(ctx, { userId: vt.verifierId, key: `explanation:${vt._id}`, activity: 'explanation_helpful', reason: `Your explanation on ${c.code} was accepted as helpful.`, complaint: c, actorId: admin._id, at: now });
    return null;
  },
});

/** Community members can add evidence while a closure is disputed or not verified. */
export const submitCaseEvidence = mutation({
  args: { code: v.string(), note: v.string(), photoId: v.optional(v.id('photos')) },
  handler: async (ctx, a) => {
    const u = await requireRole(ctx, ['community'], 'Only community members can add case evidence.');
    await assertNotRestricted(ctx, u._id, 'submit case evidence');
    const c = await complaintByCode(ctx, a.code);
    assertSameScope(u, c);
    if (c.status !== 'DISPUTED' && c.status !== 'NOT_VERIFIED') fail('Evidence can be added only while a closure is disputed or not verified.');
    const note = a.note.trim().slice(0, 600);
    if (note.length < 20) fail('Describe what you observed in at least 20 characters.');
    const mine = (await ctx.db.query('caseEvidence').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect()).filter((x) => x.userId === u._id);
    if (mine.some((x) => x.status === 'pending')) fail('Your earlier evidence on this complaint is still being reviewed.');
    if (mine.length >= 3) fail('You have already submitted evidence for this complaint three times.');
    if (a.photoId) {
      const p = await ctx.db.get(a.photoId);
      if (!p || p.uploadedBy !== u._id || p.purpose !== 'case' || p.attached) fail('The photo does not belong to this submission.');
      await ctx.db.patch(a.photoId, { attached: true });
    }
    await rateLimit(ctx, `case:${u._id}`, 10, 3600_000);
    await ctx.db.insert('caseEvidence', { complaintId: c._id, userId: u._id, note, photoId: a.photoId, status: 'pending', at: Date.now() });
    await audit(ctx, { actorId: u._id, action: 'case_evidence_submitted', complaintId: c._id, note: 'Community evidence submitted for review.' });
    return null;
  },
});

export const reviewCaseEvidence = mutation({
  args: { id: v.id('caseEvidence'), accept: v.boolean(), note: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only moderators can review case evidence.');
    const e = await ctx.db.get(a.id);
    if (!e) fail('Evidence not found.');
    const c = await ctx.db.get(e.complaintId);
    if (!c) fail('Complaint not found.');
    assertSameScope(admin, c);
    if (e.status !== 'pending') fail('This evidence was already reviewed.');
    const note = a.note.trim().slice(0, 300);
    if (!a.accept && note.length < 5) fail('Give a reason for not accepting the evidence.');
    await ctx.db.patch(e._id, { status: a.accept ? 'accepted' : 'rejected', reviewedBy: admin._id, reviewedAt: Date.now(), reviewNote: note || undefined });
    await audit(ctx, { actorId: admin._id, action: a.accept ? 'case_evidence_accepted' : 'case_evidence_rejected', complaintId: c._id, note: note || 'Reviewed.' });
    // One award per member per complaint, however many submissions they make.
    if (a.accept) await awardXp(ctx, { userId: e.userId, key: `dispute:${c._id}:${e.userId}`, activity: 'dispute_evidence', reason: `Your evidence in the disputed case ${c.code} was accepted.`, complaint: c, actorId: admin._id });
    return null;
  },
});

