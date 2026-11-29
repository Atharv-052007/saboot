import { v } from 'convex/values';
import { internalMutation, mutation } from './_generated/server';
import { vPhotoPurpose } from './lib/validators';
import { fail, rateLimit, requireUser } from './lib/permissions';

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const HOUR = 3600_000;

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const u = await requireUser(ctx);
    await rateLimit(ctx, `upload:${u._id}`, 60, HOUR);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Records an uploaded file as a photo. The file's real size, type and byte hash come from Convex
 * storage, not from the client. Pixel fingerprints (sha256, aHash) and EXIF date are client-computed
 * supportive signals.
 */
export const registerPhoto = mutation({
  args: {
    storageId: v.id('_storage'),
    sha256: v.string(),
    aHash: v.string(),
    exifDate: v.optional(v.number()),
    fileName: v.string(),
    width: v.number(),
    height: v.number(),
    purpose: vPhotoPurpose,
  },
  handler: async (ctx, a) => {
    const u = await requireUser(ctx);
    const need = a.purpose === 'report' || a.purpose === 'case' || a.purpose === 'appeal' ? 'community' : a.purpose === 'repair' ? 'authority' : 'admin';
    if (u.role !== need) fail('Your role cannot upload this kind of photo.');
    const meta = await ctx.db.system.get(a.storageId);
    if (!meta) fail('The upload could not be found. Try again.');
    if (await ctx.db.query('photos').withIndex('by_storage', (q) => q.eq('storageId', a.storageId)).first()) fail('This upload was already registered.');
    const bad = !TYPES.includes(meta.contentType ?? '') ? 'Unsupported file type. Use a JPEG, PNG or WebP photo.' : meta.size > MAX_BYTES ? 'Photo is too large. The limit is 8 MB.' : meta.size === 0 ? 'The file is empty.' : null;
    if (bad) {
      await ctx.storage.delete(a.storageId);
      fail(bad);
    }
    if (!/^[0-9a-f]{64}$/.test(a.sha256) || !/^[0-9a-f]{16}$/.test(a.aHash)) fail('Photo fingerprint is malformed.');
    if (!(a.width >= 1 && a.width <= 8192 && a.height >= 1 && a.height <= 8192)) fail('Photo dimensions are invalid.');
    const now = Date.now();
    const exifDate = a.exifDate !== undefined && Number.isFinite(a.exifDate) && a.exifDate > 0 && a.exifDate < now + 365 * 24 * HOUR ? a.exifDate : undefined;
    return await ctx.db.insert('photos', {
      storageId: a.storageId,
      sha256: a.sha256,
      fileSha256: meta.sha256,
      aHash: a.aHash,
      exifDate,
      fileName: a.fileName.replace(/[^\w.\- ]/g, '_').slice(0, 120) || 'photo.jpg',
      width: Math.round(a.width),
      height: Math.round(a.height),
      contentType: meta.contentType ?? 'application/octet-stream',
      size: meta.size,
      purpose: a.purpose,
      uploadedBy: u._id,
      uploadedAt: now,
      attached: false,
      demo: a.purpose === 'demo' || !!u.isDemo,
    });
  },
});

/** Removes uploads that were never attached to a complaint (abandoned forms). */
export const cleanupOrphans = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - 24 * HOUR;
    const orphans = await ctx.db.query('photos').withIndex('by_attached', (q) => q.eq('attached', false)).take(200);
    let n = 0;
    for (const p of orphans) {
      if (p.uploadedAt > cutoff) continue;
      await ctx.storage.delete(p.storageId);
      await ctx.db.delete(p._id);
      n++;
    }
    return n;
  },
});
