import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { currentUserOrNull, requireUser } from './lib/permissions';
import { computeXp, LEVELS, transactions, XP_RULES } from './lib/xp';
import { backfillComplaint } from './lib/xpBackfill';

/** The signed-in member's XP wallet: totals, categories, level, achievements and full history. */
export const wallet = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUserOrNull(ctx);
    if (!me || me.role !== 'community') return null;
    const summary = await computeXp(ctx, me);
    const rewards = await ctx.db.query('rewards').withIndex('by_sort').take(100);
    return {
      ...summary,
      levels: LEVELS,
      rules: XP_RULES,
      transactions: await transactions(ctx, me._id),
      milestones: rewards.map((r) => ({ name: r.milestone, xp: r.xpRequired, reached: summary.total >= r.xpRequired, active: r.active })),
    };
  },
});

export const notifications = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUserOrNull(ctx);
    if (!me) return [];
    const rows = await ctx.db.query('notifications').withIndex('by_user', (q) => q.eq('userId', me._id)).order('desc').take(30);
    return rows.map((n) => ({ id: n._id, kind: n.kind, title: n.title, body: n.body, read: n.read, at: n.at }));
  },
});

export const markNotificationsRead = mutation({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db.query('notifications').withIndex('by_user', (q) => q.eq('userId', me._id)).order('desc').take(100);
    for (const n of rows) if (!n.read) await ctx.db.patch(n._id, { read: true });
    return null;
  },
});

/**
 * One-off migration from the earlier derived-XP model: credits historical verifications, verified
 * repairs and moderated complaints, and copies admin adjustments into the ledger. Idempotent.
 */
export const backfill = internalMutation({
  args: { cursor: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const batch = await ctx.db.query('complaints').withIndex('by_createdAt', (q) => q.gt('createdAt', a.cursor ?? 0)).take(100);
    let events = 0;
    for (const c of batch) events += await backfillComplaint(ctx, c);
    if (!a.cursor)
      for (const adj of await ctx.db.query('xpAdjustments').collect()) {
        const key = `adj:${adj._id}`;
        if (await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', key)).first()) continue;
        await ctx.db.insert('xpEvents', { userId: adj.userId, key, activity: 'adjustment', xp: adj.amount, reason: adj.reason, actorId: adj.byAdmin, at: adj.at });
        events++;
      }
    return { events, nextCursor: batch.length === 100 ? batch[batch.length - 1].createdAt : null };
  },
});
