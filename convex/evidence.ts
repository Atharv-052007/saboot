import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { runEvidenceChecks } from './lib/verificationEngine';
import { assertSameScope, complaintByCode, fail, rateLimit, requireRole, transition } from './lib/permissions';

export const submit = mutation({
  args: { code: v.string(), photoId: v.id('photos'), notes: v.string() },
  handler: async (ctx, a) => {
    const u = await requireRole(ctx, ['authority'], 'Only the authority can submit repair evidence.');
    const c = await complaintByCode(ctx, a.code);
    assertSameScope(u, c);
    if (c.department !== u.affiliation) fail(`This complaint belongs to ${c.department}.`);
    if (c.status !== 'IN_PROGRESS') fail('Mark the work as In Progress before submitting repair evidence.');
    const notes = a.notes.trim().slice(0, 500);
    if (notes.length < 10) fail('Describe the repair in at least 10 characters.');
    const photo = await ctx.db.get(a.photoId);
    if (!photo || photo.uploadedBy !== u._id || photo.purpose !== 'repair') fail('The repair photo does not belong to you.');
    if (photo.attached) fail('This photo was already used as evidence.');
    await rateLimit(ctx, `evidence:${u._id}`, 30, 3600_000);

    // Checks run before the photo is attached, so it is never compared against itself.
    const checks = await runEvidenceChecks(ctx, photo, c);
    const prior = await ctx.db.query('evidence').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect();
    const now = Date.now();
    await ctx.db.insert('evidence', { complaintId: c._id, photoId: photo._id, notes, submittedBy: u._id, checks, round: prior.length + 1, submittedAt: now });
    await ctx.db.patch(photo._id, { attached: true });
    await transition(ctx, c, 'PENDING_VERIFICATION', u._id, `Repair evidence submitted: ${notes}`);
    return checks;
  },
});
