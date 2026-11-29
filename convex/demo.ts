import { v } from 'convex/values';
import { createAccount } from '@convex-dev/auth/server';
import { internalAction, internalMutation, internalQuery, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { vRole } from './lib/validators';
import { DEMO_USERS, SPECS } from './lib/demoSpecs';
import { DEMO_PHOTOS, DEPARTMENT_FOR, SLA_HOURS } from '../src/data/catalog';
import { DEMO_PASSWORD } from '../src/data/seed';
import { runEvidenceChecks } from './lib/verificationEngine';
import { backfillComplaint } from './lib/xpBackfill';
import { audit, fail, requireRole } from './lib/permissions';
import type { Status } from '../src/types';

const H = 3600_000;
const D = 24 * H;

/** Public list of the demo identities for the sign-in page. Contains no real user data. */
export const accounts = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('users').withIndex('by_isDemo', (q) => q.eq('isDemo', true)).take(50);
    const order = DEMO_USERS.map((u) => u.key);
    return rows
      .sort((a, b) => order.indexOf(a.demoKey ?? '') - order.indexOf(b.demoKey ?? ''))
      .map((u) => ({ email: u.email ?? '', name: u.name ?? '', role: u.role ?? 'community', affiliation: u.affiliation ?? '' }));
  },
});

export const findByEmail = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, a) => (await ctx.db.query('users').withIndex('email', (q) => q.eq('email', a.email)).first())?._id ?? null,
});

export const applyDemoProfile = internalMutation({
  args: { userId: v.id('users'), key: v.string(), name: v.string(), role: vRole, affiliation: v.string() },
  handler: async (ctx, a) => {
    await ctx.db.patch(a.userId, { name: a.name, role: a.role, affiliation: a.affiliation, isDemo: true, demoKey: a.key, accountStatus: 'active' });
  },
});

/** Provisions the demo identities as real Convex Auth password accounts. Run from the CLI/dashboard only. */
export const ensureDemoUsers = internalAction({
  args: {},
  handler: async (ctx) => {
    const out: string[] = [];
    for (const u of DEMO_USERS) {
      let id: Id<'users'> | null = await ctx.runQuery(internal.demo.findByEmail, { email: u.email });
      if (!id) {
        const r = await createAccount(ctx, { provider: 'password', account: { id: u.email, secret: DEMO_PASSWORD }, profile: { email: u.email, name: u.name } });
        id = r.user._id as Id<'users'>;
        out.push(`created ${u.email}`);
      } else out.push(`exists ${u.email}`);
      await ctx.runMutation(internal.demo.applyDemoProfile, { userId: id, key: u.key, name: u.name, role: u.role, affiliation: u.affiliation });
    }
    return out;
  },
});

/**
 * Replaces all demo records (and only demo records) with the fictional seed dataset.
 * Photos are fingerprinted and uploaded by the admin's browser first, then passed in by key.
 */
export const reset = mutation({
  args: { photos: v.array(v.object({ key: v.string(), photoId: v.id('photos') })) },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only the platform admin can reset demo data.');
    const photoFor: Record<string, Id<'photos'>> = {};
    for (const p of a.photos) {
      if (!(p.key in DEMO_PHOTOS)) fail(`Unknown demo photo ${p.key}.`);
      const doc = await ctx.db.get(p.photoId);
      if (!doc || doc.uploadedBy !== admin._id || doc.purpose !== 'demo' || doc.attached) fail('Demo photos must be fresh uploads by this admin.');
      photoFor[p.key] = p.photoId;
    }

    const users: Record<string, Id<'users'>> = {};
    for (const u of DEMO_USERS) {
      const doc = await ctx.db.query('users').withIndex('by_demoKey', (q) => q.eq('demoKey', u.key)).first();
      if (!doc) fail('Demo accounts are not provisioned yet. Run the demo:ensureDemoUsers function first.');
      users[u.key] = doc._id;
    }

    // 1. Remove existing demo records and their history.
    const old = await ctx.db.query('complaints').withIndex('by_demo', (q) => q.eq('demo', true)).collect();
    for (const c of old) {
      for (const t of ['evidence', 'verifications', 'escalations', 'auditLogs', 'caseEvidence', 'xpEvents'] as const)
        for (const r of await ctx.db.query(t).withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect()) await ctx.db.delete(r._id);
      await ctx.db.delete(c._id);
    }
    const keep = new Set(Object.values(photoFor));
    for (const p of await ctx.db.query('photos').withIndex('by_demo', (q) => q.eq('demo', true)).collect()) {
      if (keep.has(p._id)) continue;
      await ctx.storage.delete(p.storageId);
      await ctx.db.delete(p._id);
    }

    // 2. Insert the seed records with back-dated history.
    const now = Date.now();
    const at = (daysAgo: number, offsetH: number) => now - daysAgo * D + offsetH * H;
    const evidenceToCheck: { evId: Id<'evidence'>; complaintId: Id<'complaints'>; photoId?: Id<'photos'> }[] = [];

    for (const s of SPECS) {
      const dept = DEPARTMENT_FOR[s.category];
      const authority = users[dept === 'PMC Electrical' ? 'u_pmc_elec' : 'u_pmc_roads'];
      const createdAt = at(s.daysAgo, 0);
      const before = s.before ? photoFor[s.before] : undefined;
      const cid = await ctx.db.insert('complaints', {
        code: s.code, title: s.title, description: s.description, category: s.category, area: s.area, district: 'Pune', landmark: s.landmark,
        observedAt: at(s.daysAgo, -3), reporterId: users[s.reporter], anonymous: !!s.anonymous, beforePhotoId: before,
        status: 'REPORTED', department: dept, slaHours: SLA_HOURS[s.category], demo: true, createdAt, updatedAt: createdAt,
      });
      if (before) await ctx.db.patch(before, { attached: true });
      await audit(ctx, { actorId: users[s.reporter], action: 'status_change', complaintId: cid, newState: 'REPORTED', note: 'Complaint submitted by a community member.', at: createdAt });

      let prev: Status = 'REPORTED';
      const patch: { assigneeId?: Id<'users'>; assignedAt?: number; verifiedAt?: number } = {};
      for (const [i, st] of s.path.slice(1).entries()) {
        const when = at(s.daysAgo, 6 + i * 20);
        if (st === 'ASSIGNED') {
          patch.assigneeId = authority;
          patch.assignedAt = when;
          await audit(ctx, { actorId: authority, action: 'status_change', complaintId: cid, previousState: prev, newState: st, note: `Accepted by ${dept}.`, at: when });
        } else if (st === 'IN_PROGRESS') {
          await audit(ctx, { actorId: authority, action: 'status_change', complaintId: cid, previousState: prev, newState: st, note: 'Work crew scheduled.', at: when });
        } else if (st === 'PENDING_VERIFICATION') {
          const pid = s.after ? photoFor[s.after] : undefined;
          const notes = s.notes ?? 'Repair completed.';
          const evId = await ctx.db.insert('evidence', { complaintId: cid, photoId: pid, notes, submittedBy: authority, checks: [], round: 1, submittedAt: when });
          evidenceToCheck.push({ evId, complaintId: cid, photoId: pid });
          await audit(ctx, { actorId: authority, action: 'status_change', complaintId: cid, previousState: prev, newState: st, note: `Repair evidence submitted: ${notes}`, at: when });
          for (const [k, [uid, vote, comment]] of (s.votes ?? []).entries())
            await ctx.db.insert('verifications', { complaintId: cid, evidenceId: evId, verifierId: users[uid], verdict: vote, explanation: comment, at: at(s.daysAgo, 30 + i * 20 + k * 4) });
        } else {
          const when2 = at(s.daysAgo, 38 + i * 20);
          await audit(ctx, { actorId: 'system', action: 'status_change', complaintId: cid, previousState: prev, newState: st, note: 'Verdict calculated from two independent community verifications.', at: when2 });
          if (st === 'VERIFIED_FIXED') patch.verifiedAt = when2;
        }
        prev = st;
      }
      await ctx.db.patch(cid, { ...patch, status: prev });
      if (s.escalate) await ctx.db.insert('escalations', { complaintId: cid, byUserId: users[s.reporter], reason: s.escalate, level: 1, at: at(s.daysAgo, 60) });
    }

    // 3. Evidence checks run after every demo photo is attached, in submission order.
    for (const e of evidenceToCheck) if (e.photoId) await ctx.db.patch(e.photoId, { attached: true });
    for (const e of evidenceToCheck) {
      const photo = e.photoId ? await ctx.db.get(e.photoId) : null;
      const c = await ctx.db.get(e.complaintId);
      const checks = photo && c ? await runEvidenceChecks(ctx, photo, c) : [{ code: 'E4' as const, label: 'Photo', result: 'WARN' as const, detail: 'Demo record without a stored repair photo.' }];
      await ctx.db.patch(e.evId, { checks });
    }
    // Uploaded-but-unused demo photos are attached so the orphan cleanup does not remove them mid-demo.
    for (const id of keep) await ctx.db.patch(id, { attached: true });

    // Demo complaints that a department accepted are treated as moderated genuine (labelled as demo),
    // then XP for the seeded activity is credited through the same ledger rules as real activity.
    for (const c of await ctx.db.query('complaints').withIndex('by_demo', (q) => q.eq('demo', true)).collect()) {
      if (c.status !== 'REPORTED') await ctx.db.patch(c._id, { moderation: 'genuine', moderatedBy: 'system', moderatedAt: c.createdAt + 6 * H, moderationNote: 'Demo record' });
      await backfillComplaint(ctx, (await ctx.db.get(c._id))!);
    }

    await audit(ctx, { actorId: admin._id, action: 'demo_reset', note: `Demo data reset: ${SPECS.length} demo complaints.` });
    return SPECS.length;
  },
});
