import { v } from 'convex/values';
import { internalMutation, mutation, query, type QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { vChampionCategory, vRewardKind } from './lib/validators';
import { adjustXpEntry, computeXp, XP_RULES } from './lib/xp';
import { VOTES_REQUIRED } from './lib/verificationEngine';
import { audit, clean, currentUserOrNull, fail, rateLimit, requireRole } from './lib/permissions';
import { activeSanction, assertNotRestricted } from './lib/abuse';

const DIGITAL = ['badge', 'certificate'] as const;
const isDigital = (k: Doc<'rewards'>['kind']) => (DIGITAL as readonly string[]).includes(k);
const SPONSORED = ['discount', 'voucher'];

/** Proposed tiers. Only the two digital rewards SABOOT can deliver itself start active. */
const DEFAULT_TIERS: Omit<Doc<'rewards'>, '_id' | '_creationTime' | 'createdAt' | 'updatedAt'>[] = [
  { sortOrder: 1, milestone: 'Reporter', name: 'Reporter badge', kind: 'badge', xpRequired: 100, automatic: true, active: true, maxPerUser: 1, deductXp: false, xpCost: 0, description: 'An exclusive digital badge shown on your SABOOT profile.' },
  { sortOrder: 2, milestone: 'Guardian', name: 'Guardian certificate', kind: 'certificate', xpRequired: 300, automatic: true, active: true, maxPerUser: 1, deductXp: false, xpCost: 0, description: 'A printable digital certificate recognising your verified contributions.' },
  { sortOrder: 3, milestone: 'Protector', name: 'SABOOT merchandise or partner discount', kind: 'merchandise', xpRequired: 700, automatic: false, active: false, maxPerUser: 1, deductXp: false, xpCost: 0, description: 'Proposed tier. Becomes available once an admin configures stock or a partner discount.' },
  { sortOrder: 4, milestone: 'Community Champion', name: 'Sponsored gift voucher', kind: 'voucher', xpRequired: 1500, automatic: false, active: false, maxPerUser: 1, deductXp: false, xpCost: 0, description: 'Proposed tier. Requires a confirmed sponsor and voucher stock before it can be offered.' },
  { sortOrder: 5, milestone: 'Elite Guardian', name: 'Premium merchandise and recognition', kind: 'premium', xpRequired: 3000, automatic: false, active: false, maxPerUser: 1, deductXp: false, xpCost: 0, description: 'Proposed tier. Becomes available once an admin configures stock.' },
];

export const seedDefaults = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (await ctx.db.query('rewards').first()) return 'Rewards already configured; nothing changed.';
    const now = Date.now();
    for (const t of DEFAULT_TIERS) await ctx.db.insert('rewards', { ...t, createdAt: now, updatedAt: now });
    await ctx.db.insert('auditLogs', { actorId: 'system', action: 'rewards_seeded', note: `Seeded ${DEFAULT_TIERS.length} proposed reward tiers.`, at: now });
    return `Seeded ${DEFAULT_TIERS.length} reward tiers.`;
  },
});

/** Why a reward cannot currently be redeemed, or null when it can. Shared by queries and mutations. */
async function unavailableReason(ctx: QueryCtx, r: Doc<'rewards'>, now = Date.now()): Promise<string | null> {
  if (!r.active) return 'Not yet available. An admin has not activated this reward.';
  if (r.validFrom && now < r.validFrom) return `Opens on ${new Date(r.validFrom).toDateString()}.`;
  if (r.validUntil && now > r.validUntil) return 'This reward has expired.';
  if (!r.automatic && (r.inventory ?? 0) <= 0) return 'Out of stock.';
  if (r.sponsorId) {
    const s = await ctx.db.get(r.sponsorId);
    if (!s || s.status !== 'active') return 'The sponsor for this reward is not active.';
  }
  return null;
}

/** A reward can only be activated once it is genuinely deliverable. */
async function activationProblem(ctx: QueryCtx, r: Pick<Doc<'rewards'>, 'kind' | 'inventory' | 'sponsorId'>): Promise<string | null> {
  if (isDigital(r.kind)) return null;
  if (r.inventory === undefined || r.inventory <= 0) return 'Set the available inventory before activating a physical or sponsored reward.';
  if (SPONSORED.includes(r.kind)) {
    if (!r.sponsorId) return 'Link a confirmed sponsor before activating a sponsored reward.';
    const s = await ctx.db.get(r.sponsorId);
    if (!s || s.status !== 'active') return 'The linked sponsor must be active.';
  }
  return null;
}

const shortName = (u: Doc<'users'> | null) => {
  const parts = (u?.name ?? 'Member').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};

// ---------- member views ----------

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUserOrNull(ctx);
    if (!me) return null;
    const xp = me.role === 'community' ? await computeXp(ctx, me) : null;
    const rewards = await ctx.db.query('rewards').withIndex('by_sort').take(100);
    const claims = await ctx.db.query('redemptions').withIndex('by_user', (q) => q.eq('userId', me._id)).take(200);
    const now = Date.now();
    const items = [];
    for (const r of rewards) {
      const reason = await unavailableReason(ctx, r, now);
      const mineFor = claims.filter((c) => c.rewardId === r._id).sort((a, b) => b.requestedAt - a.requestedAt);
      const used = mineFor.filter((c) => c.status !== 'rejected').length;
      const latest = mineFor[0] ?? null;
      const reached = !!xp && xp.total >= r.xpRequired;
      // Locked: milestone not reached. Unlocked: reached but not redeemable right now. Available: can be requested.
      let state: 'locked' | 'unlocked' | 'available' | 'requested' | 'approved' | 'fulfilled' | 'rejected' | 'upcoming';
      if (latest && latest.status !== 'rejected' && used >= r.maxPerUser) state = latest.status;
      else if (!r.active) state = 'upcoming';
      else if (!reached) state = 'locked';
      else if (reason || (r.deductXp && xp!.balance < r.xpCost) || !xp!.eligible) state = latest?.status === 'rejected' ? 'rejected' : 'unlocked';
      else state = latest?.status === 'rejected' ? 'rejected' : 'available';
      const sponsor = r.sponsorId ? await ctx.db.get(r.sponsorId) : null;
      items.push({
        id: r._id, name: r.name, milestone: r.milestone, description: r.description, kind: r.kind, xpRequired: r.xpRequired,
        automatic: r.automatic, active: r.active, deductXp: r.deductXp, xpCost: r.xpCost, maxPerUser: r.maxPerUser,
        validUntil: r.validUntil ?? null, inventory: r.automatic ? null : r.inventory ?? 0,
        sponsor: sponsor && sponsor.status === 'active' ? sponsor.name : null,
        state, reason: reason ?? (xp && !xp.eligible ? `Redemption paused: ${xp.holdReason}` : r.deductXp && xp && xp.balance < r.xpCost ? `Needs ${r.xpCost} XP balance.` : null),
        canRequest: state === 'available' || (state === 'rejected' && !reason && reached && !!xp?.eligible && used < r.maxPerUser),
        claims: mineFor.map((c) => ({ id: c._id, status: c.status, requestedAt: c.requestedAt, decidedAt: c.decidedAt ?? null, decisionNote: c.decisionNote ?? null, fulfilledAt: c.fulfilledAt ?? null, fulfilmentNote: c.fulfilmentNote ?? null, certificateCode: c.certificateCode ?? null })),
      });
    }
    return { role: me.role, xp, rules: XP_RULES, items };
  },
});

export const request = mutation({
  args: { rewardId: v.id('rewards'), deliveryNote: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const me = await requireRole(ctx, ['community'], 'Only community members can redeem rewards.');
    await assertNotRestricted(ctx, me._id, 'redeem rewards');
    await rateLimit(ctx, `redeem:${me._id}`, 10, 3600_000);
    const r = await ctx.db.get(a.rewardId);
    if (!r) fail('Reward not found.');
    const reason = await unavailableReason(ctx, r);
    if (reason) fail(reason);
    const xp = await computeXp(ctx, me);
    if (!xp.eligible) fail(`Redemption is paused for this account: ${xp.holdReason}`);
    if (xp.total < r.xpRequired) fail(`You need ${r.xpRequired} XP for this reward. You have ${xp.total}.`);
    if (r.deductXp && xp.balance < r.xpCost) fail(`This reward costs ${r.xpCost} XP and your balance is ${xp.balance}.`);
    if (!r.automatic && me.isDemo) fail('Demo accounts can only claim digital rewards.');
    const prior = await ctx.db.query('redemptions').withIndex('by_reward_user', (q) => q.eq('rewardId', r._id).eq('userId', me._id)).collect();
    if (prior.filter((p) => p.status !== 'rejected').length >= r.maxPerUser) fail('You have already claimed this reward.');
    const note = a.deliveryNote ? a.deliveryNote.trim().slice(0, 500) : undefined;
    if (!r.automatic && (!note || note.length < 10)) fail('Add contact or delivery details (at least 10 characters) so the team can fulfil this reward.');

    const now = Date.now();
    const code = r.kind === 'certificate' ? `SB-CERT-${now.toString(36).toUpperCase()}-${me._id.slice(-4).toUpperCase()}` : undefined;
    const id = await ctx.db.insert('redemptions', {
      rewardId: r._id, userId: me._id, status: r.automatic ? 'fulfilled' : 'requested', xpAtRequest: xp.total, xpCharged: r.deductXp ? r.xpCost : 0,
      deliveryNote: r.automatic ? undefined : note, certificateCode: code, requestedAt: now,
      fulfilledAt: r.automatic ? now : undefined, fulfilmentNote: r.automatic ? 'Delivered digitally by SABOOT.' : undefined, demo: !!me.isDemo,
    });
    await audit(ctx, { actorId: me._id, action: 'reward_requested', note: `${r.name} requested at ${xp.total} XP${r.automatic ? '; delivered digitally' : '; awaiting admin approval'}.` });
    return { id, status: r.automatic ? 'fulfilled' : 'requested' };
  },
});

/** Certificate data for the printable view. Only the recipient or an admin can open it. */
export const certificate = query({
  args: { redemptionId: v.id('redemptions') },
  handler: async (ctx, a) => {
    const me = await currentUserOrNull(ctx);
    if (!me) return null;
    const r = await ctx.db.get(a.redemptionId);
    if (!r || (r.userId !== me._id && me.role !== 'admin') || r.status !== 'fulfilled') return null;
    const reward = await ctx.db.get(r.rewardId);
    if (!reward || reward.kind !== 'certificate') return null;
    const u = await ctx.db.get(r.userId);
    return { name: u?.name ?? 'Community member', milestone: reward.milestone, xp: r.xpAtRequest, code: r.certificateCode ?? '', issuedAt: r.fulfilledAt ?? r.requestedAt, demo: r.demo };
  },
});

export const champions = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUserOrNull(ctx);
    if (!me) return [];
    const rows = await ctx.db.query('champions').order('desc').take(60);
    const out = [];
    for (const c of rows) {
      if (c.demo !== !!me.isDemo) continue;
      const u = await ctx.db.get(c.userId);
      out.push({ id: c._id, month: c.month, category: c.category, district: c.district ?? null, name: c.userId === me._id ? 'You' : shortName(u), score: c.score });
    }
    return out;
  },
});

// ---------- admin ----------

export const adminOverview = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUserOrNull(ctx);
    if (!me || me.role !== 'admin') return null;
    const rewards = await ctx.db.query('rewards').withIndex('by_sort').take(100);
    const sponsors = await ctx.db.query('sponsors').take(100);
    const reds = (await ctx.db.query('redemptions').order('desc').take(300)).filter((r) => r.demo === !!me.isDemo);
    const redemptions = [];
    for (const r of reds) {
      const u = await ctx.db.get(r.userId);
      const rw = rewards.find((x) => x._id === r.rewardId);
      redemptions.push({ ...r, userName: u?.name ?? 'Unknown', userEmail: u?.email ?? '', rewardName: rw?.name ?? 'Deleted reward', automatic: rw?.automatic ?? false });
    }
    const users = (await ctx.db.query('users').take(1000)).filter((u) => (u.role ?? 'community') === 'community' && !!u.isDemo === !!me.isDemo);
    const members = [];
    for (const u of users.slice(0, 300)) {
      const xp = await computeXp(ctx, u);
      members.push({ id: u._id, name: u.name ?? 'Unnamed', email: u.email ?? '', xp: xp.total, balance: xp.balance, breakdown: xp.breakdown, hold: !!u.rewardsHold, holdReason: u.rewardsHoldReason ?? null, suspended: u.accountStatus === 'suspended' });
    }
    members.sort((a, b) => b.xp - a.xp);
    const flags = await suspiciousSignals(ctx, users.map((u) => u._id));
    return { rewards, sponsors, redemptions, members, flags, demoScope: !!me.isDemo };
  },
});

/** Simple review signals. They prompt a human review; nothing is penalised automatically. */
async function suspiciousSignals(ctx: QueryCtx, ids: Id<'users'>[]) {
  const idSet = new Set(ids);
  const votes = (await ctx.db.query('verifications').order('desc').take(3000)).filter((v) => idSet.has(v.verifierId));
  const byEvidence = new Map<string, Id<'users'>[]>();
  for (const v of votes) byEvidence.set(v.evidenceId, [...(byEvidence.get(v.evidenceId) ?? []), v.verifierId]);
  const pairs = new Map<string, number>();
  for (const vs of byEvidence.values()) if (vs.length >= 2) { const k = [...vs].sort().join('|'); pairs.set(k, (pairs.get(k) ?? 0) + 1); }
  const out: { userIds: Id<'users'>[]; signal: string }[] = [];
  for (const [k, n] of pairs) if (n >= 3) out.push({ userIds: k.split('|') as Id<'users'>[], signal: `Verified the same ${n} repairs together. Check they are independent people.` });
  const day = 86_400_000;
  const recent = await ctx.db.query('complaints').withIndex('by_createdAt', (q) => q.gt('createdAt', Date.now() - day)).take(2000);
  const per = new Map<Id<'users'>, number>();
  for (const c of recent) if (idSet.has(c.reporterId)) per.set(c.reporterId, (per.get(c.reporterId) ?? 0) + 1);
  for (const [u, n] of per) if (n >= 6) out.push({ userIds: [u], signal: `Filed ${n} reports in the last 24 hours.` });
  return out;
}

const rewardFields = {
  name: v.string(),
  milestone: v.string(),
  description: v.string(),
  kind: vRewardKind,
  xpRequired: v.number(),
  inventory: v.optional(v.number()),
  validFrom: v.optional(v.number()),
  validUntil: v.optional(v.number()),
  maxPerUser: v.number(),
  deductXp: v.boolean(),
  xpCost: v.number(),
  sponsorId: v.optional(v.id('sponsors')),
};

export const saveReward = mutation({
  args: { id: v.optional(v.id('rewards')), ...rewardFields },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can manage rewards.');
    if (admin.isDemo) fail('Demo admins can view but not change the reward catalogue.');
    const name = clean(a.name, 80);
    if (name.length < 3) fail('Give the reward a name.');
    if (!Number.isInteger(a.xpRequired) || a.xpRequired < 0 || a.xpRequired > 1_000_000) fail('XP requirement must be a whole number.');
    if (!Number.isInteger(a.maxPerUser) || a.maxPerUser < 1 || a.maxPerUser > 100) fail('Claims per member must be between 1 and 100.');
    if (a.inventory !== undefined && (!Number.isInteger(a.inventory) || a.inventory < 0)) fail('Inventory must be zero or a positive whole number.');
    if (a.validFrom && a.validUntil && a.validUntil <= a.validFrom) fail('The end date must be after the start date.');
    if (!Number.isInteger(a.xpCost) || a.xpCost < 0 || (a.deductXp && a.xpCost === 0)) fail('Set an XP cost when XP deduction is enabled.');
    if (a.sponsorId && !(await ctx.db.get(a.sponsorId))) fail('Sponsor not found.');
    const now = Date.now();
    const doc = {
      name, milestone: clean(a.milestone, 40) || name, description: a.description.trim().slice(0, 600), kind: a.kind, xpRequired: a.xpRequired,
      automatic: isDigital(a.kind), inventory: isDigital(a.kind) ? undefined : a.inventory, validFrom: a.validFrom, validUntil: a.validUntil,
      maxPerUser: a.maxPerUser, deductXp: a.deductXp, xpCost: a.deductXp ? a.xpCost : 0, sponsorId: a.sponsorId, updatedAt: now,
    };
    if (a.id) {
      const prev = await ctx.db.get(a.id);
      if (!prev) fail('Reward not found.');
      if (prev.active) {
        const problem = await activationProblem(ctx, doc);
        if (problem) fail(`${problem} Deactivate the reward first if you need to change this.`);
      }
      await ctx.db.patch(a.id, doc);
      await audit(ctx, { actorId: admin._id, action: 'reward_updated', note: `${name}: ${prev.xpRequired}→${a.xpRequired} XP, stock ${prev.inventory ?? '∞'}→${doc.inventory ?? '∞'}.` });
      return a.id;
    }
    const last = await ctx.db.query('rewards').withIndex('by_sort').order('desc').first();
    const id = await ctx.db.insert('rewards', { ...doc, active: false, sortOrder: (last?.sortOrder ?? 0) + 1, createdAt: now });
    await audit(ctx, { actorId: admin._id, action: 'reward_created', note: `${name} created (inactive) at ${a.xpRequired} XP.` });
    return id;
  },
});

export const setActive = mutation({
  args: { id: v.id('rewards'), active: v.boolean() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can manage rewards.');
    if (admin.isDemo) fail('Demo admins can view but not change the reward catalogue.');
    const r = await ctx.db.get(a.id);
    if (!r) fail('Reward not found.');
    if (a.active) {
      const problem = await activationProblem(ctx, r);
      if (problem) fail(problem);
    }
    await ctx.db.patch(a.id, { active: a.active, updatedAt: Date.now() });
    await audit(ctx, { actorId: admin._id, action: a.active ? 'reward_activated' : 'reward_deactivated', note: r.name });
    return null;
  },
});

export const saveSponsor = mutation({
  args: { id: v.optional(v.id('sponsors')), name: v.string(), contactName: v.optional(v.string()), contactEmail: v.optional(v.string()), agreement: v.string(), status: v.union(v.literal('active'), v.literal('inactive')) },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can manage sponsors.');
    if (admin.isDemo) fail('Demo admins cannot record sponsor partnerships.');
    const name = clean(a.name, 80);
    if (name.length < 2) fail('Enter the sponsor organisation name.');
    const agreement = a.agreement.trim().slice(0, 600);
    if (agreement.length < 10) fail('Describe the confirmed agreement (what they provide, how many, until when).');
    if (a.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.contactEmail.trim())) fail('Enter a valid contact email.');
    const doc = { name, contactName: a.contactName ? clean(a.contactName, 80) : undefined, contactEmail: a.contactEmail?.trim() || undefined, agreement, status: a.status };
    if (a.id) {
      await ctx.db.patch(a.id, doc);
      if (a.status === 'inactive')
        for (const r of await ctx.db.query('rewards').take(100)) if (r.sponsorId === a.id && r.active) await ctx.db.patch(r._id, { active: false, updatedAt: Date.now() });
      await audit(ctx, { actorId: admin._id, action: 'sponsor_updated', note: `${name} (${a.status}).` });
      return a.id;
    }
    const id = await ctx.db.insert('sponsors', { ...doc, createdAt: Date.now() });
    await audit(ctx, { actorId: admin._id, action: 'sponsor_created', note: `${name} recorded as ${a.status}.` });
    return id;
  },
});

export const decide = mutation({
  args: { id: v.id('redemptions'), approve: v.boolean(), note: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can review redemptions.');
    const r = await ctx.db.get(a.id);
    if (!r) fail('Request not found.');
    if (r.demo !== !!admin.isDemo) fail('Demo and real requests are reviewed separately.');
    if (r.status !== 'requested') fail('This request has already been reviewed.');
    const note = a.note.trim().slice(0, 400);
    if (!a.approve && note.length < 5) fail('Give a reason for rejecting the request.');
    const reward = await ctx.db.get(r.rewardId);
    if (!reward) fail('Reward not found.');
    if (a.approve) {
      if (await activeSanction(ctx, r.userId)) fail('This member is currently suspended. Approve the request after the suspension ends, or reject it with a reason.');
      if ((reward.inventory ?? 0) <= 0) fail('No stock left for this reward. Add inventory or reject the request.');
      await ctx.db.patch(reward._id, { inventory: (reward.inventory ?? 0) - 1, updatedAt: Date.now() });
    }
    await ctx.db.patch(a.id, { status: a.approve ? 'approved' : 'rejected', decidedAt: Date.now(), decidedBy: admin._id, decisionNote: note || undefined });
    await audit(ctx, { actorId: admin._id, action: a.approve ? 'redemption_approved' : 'redemption_rejected', note: `${reward.name}${note ? `: ${note}` : ''}` });
    return null;
  },
});

export const fulfil = mutation({
  args: { id: v.id('redemptions'), note: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can record fulfilment.');
    const r = await ctx.db.get(a.id);
    if (!r) fail('Request not found.');
    if (r.demo !== !!admin.isDemo) fail('Demo and real requests are handled separately.');
    if (r.status !== 'approved') fail('Only approved requests can be marked fulfilled.');
    if (await activeSanction(ctx, r.userId)) fail('This member is currently suspended. Unfulfilled rewards are held until the suspension ends.');
    const note = a.note.trim().slice(0, 400);
    if (note.length < 5) fail('Record how the reward was delivered (e.g. courier reference or hand-over date).');
    await ctx.db.patch(a.id, { status: 'fulfilled', fulfilledAt: Date.now(), fulfilledBy: admin._id, fulfilmentNote: note });
    await audit(ctx, { actorId: admin._id, action: 'redemption_fulfilled', note });
    return null;
  },
});

export const adjustXp = mutation({
  args: { userId: v.id('users'), amount: v.number(), reason: v.string() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can adjust XP.');
    const u = await ctx.db.get(a.userId);
    if (!u || (u.role ?? 'community') !== 'community') fail('XP applies to community members only.');
    if (!!u.isDemo !== !!admin.isDemo) fail('Demo admins can only adjust demo accounts.');
    if (!Number.isInteger(a.amount) || a.amount === 0 || Math.abs(a.amount) > 5000) fail('Enter a whole-number adjustment between -5000 and 5000.');
    const reason = a.reason.trim().slice(0, 300);
    if (reason.length < 10) fail('Explain the adjustment in at least 10 characters.');
    const adjId = await ctx.db.insert('xpAdjustments', { userId: a.userId, amount: a.amount, reason, byAdmin: admin._id, at: Date.now() });
    await adjustXpEntry(ctx, a.userId, a.amount, reason, admin._id, `adj:${adjId}`);
    await audit(ctx, { actorId: admin._id, action: 'xp_adjustment', note: `${u.name ?? 'Member'}: ${a.amount > 0 ? '+' : ''}${a.amount} XP. ${reason}` });
    return null;
  },
});

export const setHold = mutation({
  args: { userId: v.id('users'), hold: v.boolean(), reason: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can review accounts.');
    const u = await ctx.db.get(a.userId);
    if (!u) fail('User not found.');
    if (!!u.isDemo !== !!admin.isDemo) fail('Demo admins can only review demo accounts.');
    const reason = a.reason?.trim().slice(0, 200);
    if (a.hold && (!reason || reason.length < 5)) fail('Give a reason for placing the account under review.');
    await ctx.db.patch(a.userId, { rewardsHold: a.hold, rewardsHoldReason: a.hold ? reason : undefined });
    await audit(ctx, { actorId: admin._id, action: a.hold ? 'rewards_hold' : 'rewards_hold_cleared', note: `${u.name ?? 'Member'}${reason ? `: ${reason}` : ''}` });
    return null;
  },
});

// ---------- monthly champions ----------

function monthRange(month: string) {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) fail('Use a month like 2026-11.');
  const start = Date.UTC(+m[1], +m[2] - 1, 1);
  return { start, end: Date.UTC(+m[1], +m[2], 1) };
}

/**
 * Candidates computed from genuine records in the month (UTC). Vote direction is never scored:
 * verifiers are counted for completed rounds, whichever way they voted.
 */
export const candidates = query({
  args: { month: v.string() },
  handler: async (ctx, a) => {
    const admin = await currentUserOrNull(ctx);
    if (!admin || admin.role !== 'admin') return null;
    const { start, end } = monthRange(a.month);
    const users = new Map((await ctx.db.query('users').take(1000)).filter((u) => (u.role ?? 'community') === 'community' && !!u.isDemo === !!admin.isDemo && u.accountStatus !== 'suspended' && !u.rewardsHold).map((u) => [u._id, u]));
    const complaints = await ctx.db.query('complaints').withIndex('by_createdAt').order('desc').take(5000);
    const byId = new Map(complaints.map((c) => [c._id, c]));
    const district = (c: Doc<'complaints'> | undefined) => c?.district ?? c?.location?.district ?? 'Unknown district';

    const tally = () => new Map<Id<'users'>, number>();
    const contributor = tally(), verifier = tally(), impact = tally();
    const perDistrict = new Map<string, Map<Id<'users'>, number>>();
    const addD = (d: string, u: Id<'users'>, n: number) => { const m = perDistrict.get(d) ?? tally(); m.set(u, (m.get(u) ?? 0) + n); perDistrict.set(d, m); };

    for (const c of complaints) {
      if (!users.has(c.reporterId)) continue;
      if (c.moderation === 'genuine' && c.moderatedAt && c.moderatedAt >= start && c.moderatedAt < end) {
        contributor.set(c.reporterId, (contributor.get(c.reporterId) ?? 0) + 1);
        addD(district(c), c.reporterId, XP_RULES.COMPLAINT_GENUINE);
      }
      if (c.verifiedAt && c.verifiedAt >= start && c.verifiedAt < end) {
        impact.set(c.reporterId, (impact.get(c.reporterId) ?? 0) + 1);
        addD(district(c), c.reporterId, XP_RULES.REPAIR_VERIFIED);
      }
    }
    const votes = (await ctx.db.query('verifications').order('desc').take(5000)).filter((v) => v.at >= start && v.at < end && users.has(v.verifierId));
    const round = new Map<string, number>();
    for (const v of votes) round.set(v.evidenceId, (round.get(v.evidenceId) ?? 0) + 1);
    for (const v of votes) {
      const size = round.get(v.evidenceId)! >= VOTES_REQUIRED ? VOTES_REQUIRED : (await ctx.db.query('verifications').withIndex('by_evidence', (q) => q.eq('evidenceId', v.evidenceId)).take(VOTES_REQUIRED)).length;
      if (size < VOTES_REQUIRED) continue;
      verifier.set(v.verifierId, (verifier.get(v.verifierId) ?? 0) + 1);
      addD(district(byId.get(v.complaintId)), v.verifierId, XP_RULES.VERIFICATION);
    }

    const top = (m: Map<Id<'users'>, number>, n = 3) => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, n).map(([id, score]) => ({ userId: id, name: users.get(id)?.name ?? 'Member', score }));
    const approved = (await ctx.db.query('champions').withIndex('by_month', (q) => q.eq('month', a.month)).collect()).filter((c) => c.demo === !!admin.isDemo);
    return {
      month: a.month,
      categories: [
        { category: 'contributor' as const, label: 'Best Community Contributor', unit: 'genuine reports', candidates: top(contributor) },
        { category: 'verifier' as const, label: 'Most Helpful Verifier', unit: 'completed verifications', candidates: top(verifier) },
        { category: 'impact' as const, label: 'Highest Verified Impact', unit: 'reports verified fixed', candidates: top(impact) },
      ],
      districts: [...perDistrict.entries()].filter(([d]) => d !== 'Unknown district').map(([d, m]) => ({ district: d, candidates: top(m, 2) })).sort((x, y) => x.district.localeCompare(y.district)),
      approved: approved.map((c) => ({ id: c._id, category: c.category, district: c.district ?? null, userId: c.userId, name: users.get(c.userId)?.name ?? 'Member', score: c.score })),
    };
  },
});

export const approveChampion = mutation({
  args: { month: v.string(), category: vChampionCategory, district: v.optional(v.string()), userId: v.id('users'), score: v.number() },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can approve monthly champions.');
    monthRange(a.month);
    const u = await ctx.db.get(a.userId);
    if (!u || (u.role ?? 'community') !== 'community' || !!u.isDemo !== !!admin.isDemo) fail('Choose an eligible community member.');
    if (a.category === 'district' && !a.district) fail('Choose the district.');
    const existing = (await ctx.db.query('champions').withIndex('by_month', (q) => q.eq('month', a.month)).collect()).find((c) => c.category === a.category && (c.district ?? null) === (a.district ?? null) && c.demo === !!admin.isDemo);
    if (existing) fail('A champion is already approved for this category. Remove it first to change it.');
    await ctx.db.insert('champions', { month: a.month, category: a.category, district: a.category === 'district' ? a.district : undefined, userId: a.userId, score: a.score, approvedBy: admin._id, approvedAt: Date.now(), demo: !!admin.isDemo });
    await audit(ctx, { actorId: admin._id, action: 'champion_approved', note: `${a.month} ${a.category}${a.district ? ` (${a.district})` : ''}: ${u.name}.` });
    return null;
  },
});

export const removeChampion = mutation({
  args: { id: v.id('champions') },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only admins can change monthly champions.');
    const c = await ctx.db.get(a.id);
    if (!c || c.demo !== !!admin.isDemo) fail('Champion record not found.');
    await ctx.db.delete(a.id);
    await audit(ctx, { actorId: admin._id, action: 'champion_removed', note: `${c.month} ${c.category}${c.district ? ` (${c.district})` : ''}.` });
    return null;
  },
});

