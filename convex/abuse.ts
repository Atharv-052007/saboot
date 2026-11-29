import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { fail, rateLimit, requireRole, requireUser } from './lib/permissions';
import { activeSanction, DAY, DEFAULT_POLICY, overturnOffence, policy, userAudit } from './lib/abuse';
import { vPenalty } from './lib/validators';

const reasonOf = (s: string, min = 10) => {
  const r = s.trim().slice(0, 500);
  if (r.length < min) fail(`Record a reason of at least ${min} characters.`);
  return r;
};

async function notify(ctx: Parameters<typeof userAudit>[0], userId: Id<'users'>, title: string, body: string) {
  await ctx.db.insert('notifications', { userId, kind: 'account', title, body, read: false, at: Date.now() });
}

async function photoUrl(ctx: Parameters<typeof activeSanction>[0], id?: Id<'photos'>) {
  if (!id) return null;
  const p = await ctx.db.get(id);
  return p ? ctx.storage.getUrl(p.storageId) : null;
}

/** The signed-in member's standing. Works while suspended, so they can read reasons and appeal. */
export const myStanding = query({
  args: {},
  handler: async (ctx) => {
    const u = await requireUser(ctx).catch(() => null);
    if (!u) return null;
    const [offences, sanctions, appeals] = await Promise.all([
      ctx.db.query('offences').withIndex('by_user', (q) => q.eq('userId', u._id)).collect(),
      ctx.db.query('sanctions').withIndex('by_user', (q) => q.eq('userId', u._id)).collect(),
      ctx.db.query('appeals').withIndex('by_user', (q) => q.eq('userId', u._id)).collect(),
    ]);
    const active = await activeSanction(ctx, u._id);
    return {
      now: Date.now(),
      active: active ? { id: active._id, kind: active.kind, reason: active.reason, endsAt: active.endsAt ?? null } : null,
      offences: offences.sort((a, b) => b.at - a.at).map((o) => ({ id: o._id, code: o.complaintCode, classification: o.classification, number: o.number, reason: o.reason, penalty: o.penalty, at: o.at, status: o.status, overturnReason: o.overturnReason ?? null })),
      sanctions: sanctions.sort((a, b) => b.startsAt - a.startsAt).map((s) => ({ id: s._id, kind: s.kind, reason: s.reason, startsAt: s.startsAt, endsAt: s.endsAt ?? null, status: s.status, offenceId: s.offenceId ?? null, history: s.history.map((h) => ({ at: h.at, action: h.action, note: h.note })) })),
      appeals: appeals.sort((a, b) => b.at - a.at).map((a) => ({ id: a._id, offenceId: a.offenceId ?? null, sanctionId: a.sanctionId ?? null, explanation: a.explanation, status: a.status, decisionNote: a.decisionNote ?? null, at: a.at, reviewedAt: a.reviewedAt ?? null })),
      policy: await policy(ctx),
    };
  },
});

export const submitAppeal = mutation({
  args: { offenceId: v.optional(v.id('offences')), sanctionId: v.optional(v.id('sanctions')), explanation: v.string(), photoId: v.optional(v.id('photos')) },
  handler: async (ctx, a) => {
    const u = await requireUser(ctx);
    if (!a.offenceId && !a.sanctionId) fail('Choose the penalty you are appealing.');
    const o = a.offenceId ? await ctx.db.get(a.offenceId) : null;
    const s = a.sanctionId ? await ctx.db.get(a.sanctionId) : null;
    if ((a.offenceId && (!o || o.userId !== u._id)) || (a.sanctionId && (!s || s.userId !== u._id))) fail('You can only appeal penalties on your own account.');
    if (o && o.status !== 'active') fail('This finding has already been overturned.');
    if (s && s.status !== 'active') fail('This restriction is no longer active.');
    const explanation = a.explanation.trim().slice(0, 1500);
    if (explanation.length < 30) fail('Explain why the penalty is wrong in at least 30 characters.');
    const mine = await ctx.db.query('appeals').withIndex('by_user', (q) => q.eq('userId', u._id)).collect();
    const target = (x: Doc<'appeals'>) => (o && x.offenceId === o._id) || (s && x.sanctionId === s._id);
    if (mine.some((x) => target(x) && (x.status === 'pending' || x.status === 'under_review'))) fail('You already have an open appeal for this penalty.');
    if (mine.filter(target).length >= 3) fail('This penalty has already been appealed three times.');
    if (a.photoId) {
      const p = await ctx.db.get(a.photoId);
      if (!p || p.uploadedBy !== u._id || p.purpose !== 'appeal' || p.attached) fail('The attachment does not belong to this appeal.');
      await ctx.db.patch(a.photoId, { attached: true });
    }
    await rateLimit(ctx, `appeal:${u._id}`, 5, DAY);
    const id = await ctx.db.insert('appeals', { userId: u._id, offenceId: o?._id ?? s?.offenceId, sanctionId: s?._id, explanation, photoId: a.photoId, status: 'pending', at: Date.now() });
    await userAudit(ctx, u._id, u._id, 'appeal_submitted', `Appeal against ${o ? `offence on ${o.complaintCode}` : `${s!.kind}`}.`, o?.complaintId);
    return id;
  },
});

// ---------------- admin ----------------

export const adminOverview = query({
  args: {},
  handler: async (ctx) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can open abuse management.');
    const demo = !!admin.isDemo;
    const users = (await ctx.db.query('users').collect()).filter((u) => !!u.isDemo === demo && (u.role ?? 'community') === 'community');
    const complaints = (await ctx.db.query('complaints').withIndex('by_demo', (q) => q.eq('demo', demo)).collect());
    const [offences, sanctions, appeals] = await Promise.all([ctx.db.query('offences').collect(), ctx.db.query('sanctions').collect(), ctx.db.query('appeals').collect()]);
    const name = new Map(users.map((u) => [u._id, u.name ?? u.email ?? 'Member']));
    const now = Date.now();
    const rows = await Promise.all(users.map(async (u) => {
      const mine = complaints.filter((c) => c.reporterId === u._id);
      const act = await activeSanction(ctx, u._id);
      const s = sanctions.filter((x) => x.userId === u._id);
      return {
        id: u._id, name: u.name ?? 'Member', email: u.email ?? '', complaints: mine.length,
        confirmedFake: offences.filter((o) => o.userId === u._id && o.status === 'active').length,
        overturned: offences.filter((o) => o.userId === u._id && o.status === 'overturned').length,
        pendingModeration: mine.filter((c) => !c.moderation || c.moderation === 'pending').length,
        flagged: mine.filter((c) => c.reviewFlags?.length && (!c.moderation || c.moderation === 'pending')).length,
        warnings: s.filter((x) => x.kind === 'warning').length,
        suspensions: s.filter((x) => x.kind !== 'warning').length,
        status: u.accountStatus === 'suspended' ? 'disabled' : act ? (act.kind === 'permanent_review' ? 'permanent review' : 'suspended') : 'active',
        activeSanction: act ? { id: act._id, kind: act.kind, endsAt: act.endsAt ?? null, reason: act.reason } : null,
        history: s.sort((a, b) => b.startsAt - a.startsAt).map((x) => ({ id: x._id, kind: x.kind, reason: x.reason, startsAt: x.startsAt, endsAt: x.endsAt ?? null, status: x.status, expired: x.endsAt !== undefined && x.endsAt <= now, history: x.history.map((h) => ({ at: h.at, action: h.action, note: h.note })) })),
        offences: offences.filter((o) => o.userId === u._id).map((o) => ({ id: o._id, code: o.complaintCode, classification: o.classification, number: o.number, reason: o.reason, status: o.status, at: o.at })),
      };
    }));
    const ids = new Set(users.map((u) => u._id));
    return {
      now,
      policy: await policy(ctx),
      users: rows.sort((a, b) => b.confirmedFake - a.confirmedFake || b.flagged - a.flagged || a.name.localeCompare(b.name)),
      flagged: complaints.filter((c) => c.reviewFlags?.length && (!c.moderation || c.moderation === 'pending')).sort((a, b) => b.createdAt - a.createdAt)
        .map((c) => ({ code: c.code, title: c.title, reporter: name.get(c.reporterId) ?? 'Member', reporterId: c.reporterId, flags: c.reviewFlags!, createdAt: c.createdAt })),
      appeals: await Promise.all(appeals.filter((a) => ids.has(a.userId)).sort((a, b) => Number(b.status === 'pending' || b.status === 'under_review') - Number(a.status === 'pending' || a.status === 'under_review') || b.at - a.at).map(async (a) => {
        const o = a.offenceId ? await ctx.db.get(a.offenceId) : null;
        const s = a.sanctionId ? await ctx.db.get(a.sanctionId) : null;
        return { id: a._id, user: name.get(a.userId) ?? 'Member', userId: a.userId, explanation: a.explanation, status: a.status, at: a.at, decisionNote: a.decisionNote ?? null, attachment: await photoUrl(ctx, a.photoId),
          target: o ? `Offence ${o.number}: ${o.complaintCode} (${o.classification === 'spam' ? 'spam' : 'false / misleading'})${o.status === 'overturned' ? ' - overturned' : ''}` : s ? `${s.kind} - ${s.reason}` : 'Penalty', };
      })),
    };
  },
});

const vStep = v.object({ offence: v.number(), penalty: vPenalty, days: v.number() });

export const setPolicy = mutation({
  args: { steps: v.array(vStep), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can change the penalty policy.');
    const reason = reasonOf(a.reason);
    if (!a.steps.length || a.steps.length > 10) fail('Configure between 1 and 10 penalty steps.');
    const seen = new Set<number>();
    for (const s of a.steps) {
      if (!Number.isInteger(s.offence) || s.offence < 1 || s.offence > 50 || seen.has(s.offence)) fail('Each step needs a unique offence number from 1 to 50.');
      seen.add(s.offence);
      if (s.penalty === 'suspension' && (!Number.isInteger(s.days) || s.days < 1 || s.days > 3650)) fail('Suspension length must be 1 to 3650 days.');
      if (s.penalty !== 'suspension' && s.days !== 0) fail('Only suspensions have a length in days.');
    }
    const steps = a.steps.slice().sort((x, y) => x.offence - y.offence);
    const row = await ctx.db.query('penaltyPolicy').first();
    if (row) await ctx.db.patch(row._id, { steps, updatedBy: admin._id, updatedAt: Date.now() });
    else await ctx.db.insert('penaltyPolicy', { steps, updatedBy: admin._id, updatedAt: Date.now() });
    await ctx.db.insert('auditLogs', { actorId: admin._id, action: 'penalty_policy_changed', note: `${steps.map((s) => `${s.offence}: ${s.penalty}${s.days ? ` ${s.days}d` : ''}`).join('; ')}. ${reason}`, at: Date.now() });
    return null;
  },
});

export const resetPolicy = mutation({
  args: {},
  handler: async (ctx) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can change the penalty policy.');
    const row = await ctx.db.query('penaltyPolicy').first();
    if (row) await ctx.db.patch(row._id, { steps: DEFAULT_POLICY, updatedBy: admin._id, updatedAt: Date.now() });
    await ctx.db.insert('auditLogs', { actorId: admin._id, action: 'penalty_policy_changed', note: 'Reset to the default ladder.', at: Date.now() });
    return null;
  },
});

async function target(ctx: Parameters<typeof activeSanction>[0], admin: { _id: Id<'users'>; isDemo?: boolean }, userId: Id<'users'>) {
  const u = await ctx.db.get(userId);
  if (!u) fail('Member not found.');
  if (!!u.isDemo !== !!admin.isDemo) fail('Demo and real accounts are managed separately.');
  if ((u.role ?? 'community') !== 'community') fail('Penalties apply to community accounts only.');
  if (u._id === admin._id) fail('You cannot penalise your own account.');
  return u;
}

export const issueWarning = mutation({
  args: { userId: v.id('users'), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can issue warnings.');
    await target(ctx, admin, a.userId);
    const reason = reasonOf(a.reason);
    const now = Date.now();
    await ctx.db.insert('sanctions', { userId: a.userId, kind: 'warning', reason, startsAt: now, byAdmin: admin._id, status: 'active', history: [{ at: now, by: admin._id, action: 'issued', note: 'Manual warning' }] });
    await userAudit(ctx, admin._id, a.userId, 'warning_issued', reason);
    await notify(ctx, a.userId, 'Warning issued', `${reason} You can appeal from Account standing.`);
    return null;
  },
});

export const suspend = mutation({
  args: { userId: v.id('users'), days: v.number(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can suspend accounts.');
    await target(ctx, admin, a.userId);
    const reason = reasonOf(a.reason);
    if (!Number.isInteger(a.days) || a.days < 1 || a.days > 3650) fail('Suspension length must be 1 to 3650 days.');
    const now = Date.now();
    await ctx.db.insert('sanctions', { userId: a.userId, kind: 'suspension', reason, startsAt: now, endsAt: now + a.days * DAY, byAdmin: admin._id, status: 'active', history: [{ at: now, by: admin._id, action: 'issued', note: `Manual ${a.days}-day suspension` }] });
    await userAudit(ctx, admin._id, a.userId, 'account_suspended', `${a.days} days. ${reason}`);
    await notify(ctx, a.userId, 'Account suspended', `Reporting, verifying, XP and redemptions are paused for ${a.days} days. Reason: ${reason}`);
    return null;
  },
});

export const extendSuspension = mutation({
  args: { sanctionId: v.id('sanctions'), days: v.number(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can extend suspensions.');
    const s = await ctx.db.get(a.sanctionId);
    if (!s) fail('Suspension not found.');
    await target(ctx, admin, s.userId);
    const reason = reasonOf(a.reason);
    const now = Date.now();
    if (s.kind !== 'suspension' || s.status !== 'active' || (s.endsAt ?? 0) <= now) fail('Only an active suspension can be extended.');
    if (!Number.isInteger(a.days) || a.days < 1 || a.days > 3650) fail('Extend by 1 to 3650 days.');
    const endsAt = s.endsAt! + a.days * DAY;
    await ctx.db.patch(s._id, { endsAt, history: [...s.history, { at: now, by: admin._id, action: 'extended', note: `+${a.days} days: ${reason}` }] });
    await userAudit(ctx, admin._id, s.userId, 'suspension_extended', `+${a.days} days. ${reason}`);
    await notify(ctx, s.userId, 'Suspension extended', `Your suspension was extended by ${a.days} days. Reason: ${reason}`);
    return null;
  },
});

/** Lifts every active restriction. Offence records stay; overturn them through an appeal. */
export const reinstate = mutation({
  args: { userId: v.id('users'), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can reinstate accounts.');
    await target(ctx, admin, a.userId);
    const reason = reasonOf(a.reason);
    const now = Date.now();
    let n = 0;
    for (const s of await ctx.db.query('sanctions').withIndex('by_user', (q) => q.eq('userId', a.userId)).collect())
      if (s.status === 'active' && s.kind !== 'warning') { n++; await ctx.db.patch(s._id, { status: 'lifted', liftedAt: now, liftedBy: admin._id, history: [...s.history, { at: now, by: admin._id, action: 'lifted', note: reason }] }); }
    if (!n) fail('This account has no active restriction.');
    await userAudit(ctx, admin._id, a.userId, 'account_reinstated', reason);
    await notify(ctx, a.userId, 'Account reinstated', `Your restrictions were lifted. ${reason}`);
    return null;
  },
});

export const reviewAppeal = mutation({
  args: { id: v.id('appeals'), decision: v.union(v.literal('under_review'), v.literal('approved'), v.literal('rejected')), note: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can review appeals.');
    const ap = await ctx.db.get(a.id);
    if (!ap) fail('Appeal not found.');
    await target(ctx, admin, ap.userId);
    if (ap.status === 'approved' || ap.status === 'rejected') fail('This appeal has already been decided.');
    if (a.decision === 'under_review' && ap.status === 'under_review') fail('This appeal is already under review.');
    const note = a.decision === 'under_review' ? a.note.trim().slice(0, 500) : reasonOf(a.note);
    const now = Date.now();
    await ctx.db.patch(ap._id, { status: a.decision, reviewedBy: admin._id, reviewedAt: now, decisionNote: note || undefined });
    if (a.decision === 'approved') {
      const o = ap.offenceId ? await ctx.db.get(ap.offenceId) : null;
      if (o && o.status === 'active') await overturnOffence(ctx, o, admin._id, `Appeal approved: ${note}`);
      else if (ap.sanctionId) {
        const s = await ctx.db.get(ap.sanctionId);
        if (s && s.status === 'active') await ctx.db.patch(s._id, { status: 'lifted', liftedAt: now, liftedBy: admin._id, history: [...s.history, { at: now, by: admin._id, action: 'lifted', note: `Appeal approved: ${note}` }] });
      }
    }
    await userAudit(ctx, admin._id, ap.userId, `appeal_${a.decision}`, note || 'Appeal opened for review.');
    if (a.decision !== 'under_review') await notify(ctx, ap.userId, a.decision === 'approved' ? 'Appeal approved' : 'Appeal rejected', a.decision === 'approved' ? `Your appeal was approved and the penalty reversed. ${note}` : `Your appeal was rejected; the penalty stays in place. ${note}`);
    return null;
  },
});

/** Test helper (CLI/admin key only): moves a suspension's end into the past to exercise automatic expiry. */
export const testExpireSanctions = internalMutation({
  args: { userId: v.id('users') },
  handler: async (ctx, a) => {
    for (const s of await ctx.db.query('sanctions').withIndex('by_user', (q) => q.eq('userId', a.userId)).collect())
      if (s.status === 'active' && s.kind === 'suspension') await ctx.db.patch(s._id, { endsAt: Date.now() - 1000 });
    return null;
  },
});
