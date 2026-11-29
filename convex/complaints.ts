import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { vArea, vCategory, vLocation, vStatus } from './lib/validators';
import { DEPARTMENT_FOR, SLA_HOURS } from '../src/data/catalog';
import { pointInGeometry, validCoords, type Geometry } from '../src/services/geo/boundary';
import maharashtra from '../src/data/maharashtra.json';
import { AUTHORITY_TRANSITIONS } from './lib/verificationEngine';
import { assertSameScope, audit, clean, complaintByCode, fail, nextCounter, rateLimit, requireRole, transition } from './lib/permissions';
import { assertNotRestricted, detectSignals } from './lib/abuse';

const HOUR = 3600_000;

export const create = mutation({
  args: {
    title: v.string(),
    category: vCategory,
    description: v.string(),
    area: vArea,
    landmark: v.string(),
    observedAt: v.number(),
    anonymous: v.boolean(),
    photoId: v.optional(v.id('photos')),
    latitude: v.optional(v.number()),
    longitude: v.optional(v.number()),
    locationAccuracy: v.optional(v.number()),
    location: v.optional(vLocation),
  },
  handler: async (ctx, a) => {
    const u = await requireRole(ctx, ['community'], 'Only community members can report issues.');
    await assertNotRestricted(ctx, u._id, 'submit new complaints');
    await rateLimit(ctx, `report:${u._id}`, 10, HOUR);

    const title = clean(a.title, 90);
    const description = a.description.trim().slice(0, 1000);
    if (title.length < 6) fail('Give a short title of at least 6 characters.');
    if (description.length < 15) fail('Describe the problem in at least 15 characters.');
    const now = Date.now();
    if (!Number.isFinite(a.observedAt) || a.observedAt > now + 5 * 60_000) fail('The observed date cannot be in the future.');
    if (a.observedAt < now - 365 * 24 * HOUR) fail('The observed date must be within the last year.');

    const harassment = a.category === 'Harassment hotspot';
    if (!a.photoId && !harassment) fail('A photo is required for infrastructure issues.');
    if (a.photoId) {
      const p = await ctx.db.get(a.photoId);
      if (!p || p.uploadedBy !== u._id || p.purpose !== 'report') fail('The photo does not belong to this report.');
      if (p.attached) fail('This photo is already attached to a complaint.');
    }

    if (!validCoords(a.latitude, a.longitude)) fail('Pin the exact location of the problem on the map.');
    if (!pointInGeometry(a.latitude, a.longitude!, maharashtra as Geometry)) fail('The pinned location is outside Maharashtra. SABOOT currently accepts reports from Maharashtra only.');
    const area = clean(a.area, 80);
    if (area.length < 2) fail('The location needs an area or locality name.');
    const opt = (s: string | undefined, max: number) => (s ? clean(s, max) || undefined : undefined);
    // Harassment reports stay area-level: coordinates are coarsened to about 100 m and no street address is kept.
    const lat = harassment ? Math.round(a.latitude * 1000) / 1000 : a.latitude;
    const lng = harassment ? Math.round(a.longitude! * 1000) / 1000 : a.longitude!;
    const loc = a.location;
    const location = loc
      ? {
          district: opt(loc.district, 60), city: opt(loc.city, 80), taluka: opt(loc.taluka, 80), locality: opt(loc.locality, 80),
          formattedAddress: harassment ? undefined : opt(loc.formattedAddress, 300),
          selectedAt: Math.min(loc.selectedAt, now), source: loc.source,
        }
      : { selectedAt: now, source: 'map' as const };

    const code = `SB-${await nextCounter(ctx, 'complaintCode', 2001)}`;
    const reviewFlags = await detectSignals(ctx, u._id, { title, description, category: a.category, latitude: lat, longitude: lng, photoId: a.photoId });
    const id = await ctx.db.insert('complaints', {
      code,
      title,
      description,
      category: a.category,
      area,
      district: location.district,
      landmark: clean(a.landmark, 120),
      latitude: lat,
      longitude: lng,
      locationAccuracy: a.locationAccuracy !== undefined && !harassment ? Math.max(0, Math.round(a.locationAccuracy)) : undefined,
      location,
      observedAt: a.observedAt,
      reporterId: u._id,
      anonymous: harassment || a.anonymous,
      beforePhotoId: a.photoId,
      status: 'REPORTED',
      department: DEPARTMENT_FOR[a.category],
      slaHours: SLA_HOURS[a.category],
      demo: !!u.isDemo,
      reviewFlags: reviewFlags.length ? reviewFlags : undefined,
      createdAt: now,
      updatedAt: now,
    });
    if (a.photoId) await ctx.db.patch(a.photoId, { attached: true });
    await audit(ctx, { actorId: u._id, action: 'status_change', complaintId: id, newState: 'REPORTED', note: 'Complaint submitted by a community member.', at: now });
    return code;
  },
});

export const authorityUpdate = mutation({
  args: { code: v.string(), to: vStatus, note: v.string() },
  handler: async (ctx, a) => {
    const u = await requireRole(ctx, ['authority'], 'Only the authority can update work status.');
    const c = await complaintByCode(ctx, a.code);
    assertSameScope(u, c);
    if (c.department !== u.affiliation) fail(`This complaint belongs to ${c.department}.`);
    if (!(AUTHORITY_TRANSITIONS[c.status] ?? []).includes(a.to))
      fail(`An authority cannot move a complaint from ${c.status} to ${a.to}. Verdicts come only from community verification.`);
    await rateLimit(ctx, `authority:${u._id}`, 120, HOUR);
    const note = clean(a.note, 200) || (a.to === 'ASSIGNED' ? `Accepted by ${c.department}.` : c.status === 'ASSIGNED' ? 'Work started.' : 'Work reopened after the previous repair was not verified.');
    await transition(ctx, c, a.to, u._id, note, a.to === 'ASSIGNED' ? { assigneeId: u._id, assignedAt: Date.now() } : {});
    return null;
  },
});
