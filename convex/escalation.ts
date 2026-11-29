import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { assertSameScope, audit, complaintByCode, fail, rateLimit, requireRole } from './lib/permissions';

const HOUR = 3600_000;

/** Records an escalation inside SABOOT. Nothing is sent to any external office. */
export const escalate = mutation({
  args: { code: v.string(), reason: v.string() },
  handler: async (ctx, a) => {
    const u = await requireRole(ctx, ['community', 'admin'], 'The responsible authority cannot escalate its own complaint.');
    const c = await complaintByCode(ctx, a.code);
    assertSameScope(u, c);
    const now = Date.now();
    const overdue = ['REPORTED', 'ASSIGNED', 'IN_PROGRESS'].includes(c.status) && now > (c.assignedAt ?? c.createdAt) + c.slaHours * HOUR;
    if (!(c.status === 'NOT_VERIFIED' || c.status === 'DISPUTED' || overdue)) fail('Only overdue, disputed or not-verified complaints can be escalated.');
    const reason = a.reason.trim().slice(0, 500);
    if (reason.length < 10) fail('Give a reason of at least 10 characters.');
    const prior = await ctx.db.query('escalations').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect();
    if (prior.some((e) => e.byUserId === u._id && now - e.at < 24 * HOUR)) fail('You escalated this complaint in the last 24 hours.');
    await rateLimit(ctx, `escalate:${u._id}`, 10, HOUR);
    await ctx.db.insert('escalations', { complaintId: c._id, byUserId: u._id, reason, level: prior.length + 1, at: now });
    await audit(ctx, { actorId: u._id, action: 'escalated', complaintId: c._id, note: `Escalated to level ${prior.length + 1}: ${reason}`, at: now });
    return prior.length + 1;
  },
});
