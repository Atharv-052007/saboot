import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import type { AppData, Complaint, Photo, User, Verification } from '../src/types';
import { currentUserOrNull, rateLimit, requireUser } from './lib/permissions';

/** Bounded so one reactive subscription stays well inside Convex read limits. */
const MAX_COMPLAINTS = 300;
const MAX_USERS = 1000;
const iso = (n: number) => new Date(n).toISOString();
const ANON = 'anonymous';

/**
 * Everything a signed-in user may see, shaped like the frontend's AppData.
 * Re-runs automatically when any underlying record changes (Convex reactivity).
 */
export const snapshot = query({
  args: {},
  handler: async (ctx): Promise<{ me: string; data: AppData } | null> => {
    const viewer = await currentUserOrNull(ctx);
    if (!viewer) return null;
    const isAdmin = viewer.role === 'admin';

    const rawUsers = await ctx.db.query('users').take(MAX_USERS);
    const users: User[] = rawUsers.map((u) => {
      const role = u.role ?? 'community';
      const self = u._id === viewer._id;
      return {
        id: u._id,
        // Community members' names are only visible to admins and to themselves.
        name: role === 'community' && !isAdmin && !self ? 'Community member' : u.name ?? 'Unnamed user',
        role,
        affiliation: u.affiliation ?? 'Community member',
        email: isAdmin || self ? u.email ?? '' : '',
        isDemo: !!u.isDemo,
        suspended: isAdmin ? u.accountStatus === 'suspended' : undefined,
      };
    });

    const rows = await ctx.db.query('complaints').withIndex('by_createdAt').order('desc').take(MAX_COMPLAINTS);
    const photoIds = new Set<Id<'photos'>>();
    const complaints: Complaint[] = [];
    const verifications: Verification[] = [];

    for (const c of rows) {
      const hidden = c.anonymous && !isAdmin && c.reporterId !== viewer._id;
      const actor = (id: Id<'users'> | 'system') => (hidden && id === c.reporterId ? ANON : id);
      const [evs, logs, escs, votes, cases] = await Promise.all([
        ctx.db.query('evidence').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect(),
        ctx.db.query('auditLogs').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect(),
        ctx.db.query('escalations').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect(),
        ctx.db.query('verifications').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect(),
        ctx.db.query('caseEvidence').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect(),
      ]);
      if (c.beforePhotoId) photoIds.add(c.beforePhotoId);
      for (const ce of cases) if (ce.photoId) photoIds.add(ce.photoId);
      evs.sort((x, y) => x.round - y.round);
      for (const e of evs) {
        if (e.photoId) photoIds.add(e.photoId);
        for (const k of e.checks) if (k.matchPhotoId) photoIds.add(k.matchPhotoId as Id<'photos'>);
      }
      complaints.push({
        id: c.code,
        title: c.title,
        category: c.category,
        description: c.description,
        area: c.area,
        landmark: c.landmark,
        observedAt: iso(c.observedAt),
        createdAt: iso(c.createdAt),
        reporterId: actor(c.reporterId),
        anonymous: c.anonymous,
        status: c.status,
        department: c.department,
        assigneeId: c.assigneeId ?? null,
        assignedAt: c.assignedAt ? iso(c.assignedAt) : null,
        slaHours: c.slaHours,
        beforePhotoId: c.beforePhotoId ?? null,
        evidence: evs.map((e) => ({ id: e._id, photoId: e.photoId ?? '', notes: e.notes, submittedBy: e.submittedBy, submittedAt: iso(e.submittedAt), checks: e.checks })),
        timeline: logs
          .filter((l) => l.action === 'status_change' && l.newState)
          .sort((x, y) => x.at - y.at)
          .map((l) => ({ id: l._id, at: iso(l.at), from: l.previousState ?? null, to: l.newState!, byUserId: actor(l.actorId), note: l.note })),
        escalations: escs.sort((x, y) => x.at - y.at).map((e) => ({ id: e._id, at: iso(e.at), byUserId: actor(e.byUserId), reason: e.reason, level: e.level })),
        verifiedAt: c.verifiedAt ? iso(c.verifiedAt) : null,
        demo: c.demo,
        latitude: c.latitude ?? null,
        longitude: c.longitude ?? null,
        locationAccuracy: c.locationAccuracy ?? null,
        district: c.district ?? null,
        location: c.location
          ? {
              district: c.location.district ?? null, city: c.location.city ?? null, taluka: c.location.taluka ?? null, locality: c.location.locality ?? null,
              formattedAddress: c.location.formattedAddress ?? null, selectedAt: iso(c.location.selectedAt), source: c.location.source,
            }
          : null,
        moderation: c.moderation ?? 'pending',
        moderationNote: c.moderationNote ?? null,
        duplicateOf: c.duplicateOf ?? null,
        reviewFlags: viewer?.role === 'admin' || (viewer?.role === 'authority' && viewer.affiliation === c.department) ? c.reviewFlags ?? [] : [],
        evidenceAccepted: !!c.evidenceAccepted,
        caseEvidence: cases.map((ce) => ({ id: ce._id, userId: actor(ce.userId), note: ce.note, photoId: ce.photoId ?? null, status: ce.status, reviewNote: ce.reviewNote ?? null, at: iso(ce.at) })),
      });
      for (const vt of votes)
        verifications.push({ id: vt._id, complaintId: c.code, evidenceId: vt.evidenceId, userId: vt.verifierId, vote: vt.verdict, comment: vt.explanation, at: iso(vt.at), helpful: !!vt.helpfulBy });
    }

    const photos: Record<string, Photo> = {};
    for (const pid of photoIds) {
      const p = (await ctx.db.get(pid)) as Doc<'photos'> | null;
      if (!p) continue;
      const url = await ctx.storage.getUrl(p.storageId);
      if (!url) continue;
      photos[p._id] = {
        id: p._id, dataUrl: url, sha256: p.sha256, aHash: p.aHash, exifDate: p.exifDate ? iso(p.exifDate) : null,
        uploadedAt: iso(p.uploadedAt), fileName: p.fileName, width: p.width, height: p.height, uploadedBy: p.uploadedBy,
      };
    }

    const counter = async (name: string) => (await ctx.db.query('counters').withIndex('by_name', (q) => q.eq('name', name)).unique())?.value ?? 0;
    const answered = !!(await ctx.db.query('feedback').withIndex('by_user', (q) => q.eq('userId', viewer._id)).first());

    return {
      me: viewer._id,
      data: { users, complaints, photos, verifications, confidence: { yes: await counter('feedbackYes'), no: await counter('feedbackNo'), answered } },
    };
  },
});

/** One anonymous "did this help" answer per account. Only aggregate counts are exposed. */
export const recordFeedback = mutation({
  args: { helpful: v.boolean() },
  handler: async (ctx, a) => {
    const u = await requireUser(ctx);
    if (await ctx.db.query('feedback').withIndex('by_user', (q) => q.eq('userId', u._id)).first()) return false;
    await rateLimit(ctx, `feedback:${u._id}`, 5, 3600_000);
    await ctx.db.insert('feedback', { userId: u._id, helpful: a.helpful, at: Date.now() });
    const name = a.helpful ? 'feedbackYes' : 'feedbackNo';
    const row = await ctx.db.query('counters').withIndex('by_name', (q) => q.eq('name', name)).unique();
    if (row) await ctx.db.patch(row._id, { value: row.value + 1 });
    else await ctx.db.insert('counters', { name, value: 1 });
    return true;
  },
});
