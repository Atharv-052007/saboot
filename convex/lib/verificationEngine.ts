/**
 * Server-side verification engine. The verdict rules themselves live in the shared pure module
 * `src/services/verification/verdict.ts` (unit tested); this file supplies database-backed inputs.
 */
import type { QueryCtx } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';
import type { EvidenceCheck } from '../../src/types';
import { hamming, NEAR_DUP_THRESHOLD } from '../../src/services/evidence/hamming';

export { computeVerdict, AUTHORITY_TRANSITIONS, VOTES_REQUIRED } from '../../src/services/verification/verdict';

const DAY = 86_400_000;
const MAX_COMPARE = 3000;

function fmt(ms: number) {
  return new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

/** Describes where a stored photo is used, e.g. "report photo of SB-1004". */
async function photoRole(ctx: QueryCtx, p: Doc<'photos'>, complaint: Doc<'complaints'>) {
  const ev = await ctx.db.query('evidence').withIndex('by_photo', (q) => q.eq('photoId', p._id)).first();
  if (ev) {
    const c = ev.complaintId === complaint._id ? complaint : await ctx.db.get(ev.complaintId);
    return { role: c?._id === complaint._id ? 'repair photo of this complaint' : `repair photo of ${c?.code ?? 'another complaint'}`, code: c?.code };
  }
  const own = await ctx.db.query('complaints').withIndex('by_beforePhoto', (q) => q.eq('beforePhotoId', p._id)).take(10);
  const c = own.find((x) => x._id === complaint._id) ?? own[0];
  return { role: c?._id === complaint._id ? 'report photo of this complaint' : `report photo of ${c?.code ?? 'another complaint'}`, code: c?.code };
}

/**
 * Supportive integrity checks for an after-repair photo, compared with every attached photo.
 * These are technical signals only; they never prove or disprove a repair on their own.
 */
export async function runEvidenceChecks(ctx: QueryCtx, photo: Doc<'photos'>, complaint: Doc<'complaints'>): Promise<EvidenceCheck[]> {
  const set = (await ctx.db.query('photos').withIndex('by_attached', (q) => q.eq('attached', true)).order('desc').take(MAX_COMPARE)).filter((p) => p._id !== photo._id);
  const checks: EvidenceCheck[] = [];

  const exact = set.find((s) => s.sha256 === photo.sha256 || s.fileSha256 === photo.fileSha256);
  if (exact) {
    const r = await photoRole(ctx, exact, complaint);
    checks.push({ code: 'E1', label: 'Exact duplicate', result: 'FAIL', detail: `SHA-256 identical to the ${r.role}. The same image was submitted again.`, matchPhotoId: exact._id, matchComplaintId: r.code });
    checks.push({ code: 'E2', label: 'Visual similarity', result: 'INFO', detail: 'Skipped because the photo is an exact duplicate.' });
  } else {
    checks.push({ code: 'E1', label: 'Exact duplicate', result: 'PASS', detail: `SHA-256 matches none of ${set.length} stored photos.` });
    let best: { d: number; p: Doc<'photos'> } | null = null;
    for (const p of set) {
      const d = hamming(photo.aHash, p.aHash);
      if (!best || d < best.d) best = { d, p };
    }
    if (best && best.d <= NEAR_DUP_THRESHOLD) {
      const r = await photoRole(ctx, best.p, complaint);
      checks.push({ code: 'E2', label: 'Visual similarity', result: 'FAIL', detail: `Looks almost identical to the ${r.role} (difference ${best.d}/64, threshold ${NEAR_DUP_THRESHOLD}). It may be a re-saved or edited copy.`, matchPhotoId: best.p._id, matchComplaintId: r.code, distance: best.d });
    } else
      checks.push({ code: 'E2', label: 'Visual similarity', result: 'PASS', detail: best ? `Visually distinct from all stored photos (closest difference ${best.d}/64).` : 'No stored photos to compare against.', distance: best?.d });
  }

  if (photo.exifDate === undefined) {
    checks.push({ code: 'E3', label: 'Capture date', result: 'WARN', detail: 'No camera date in the photo metadata, so the capture date could not be checked.' });
  } else if (photo.exifDate < complaint.createdAt - DAY / 24) {
    checks.push({ code: 'E3', label: 'Capture date', result: 'FAIL', detail: `Camera date ${fmt(photo.exifDate)} is before the complaint was reported (${fmt(complaint.createdAt)}).` });
  } else if (photo.exifDate > photo.uploadedAt + DAY) {
    checks.push({ code: 'E3', label: 'Capture date', result: 'WARN', detail: `Camera date ${fmt(photo.exifDate)} is later than the upload time. The device clock may be wrong.` });
  } else {
    checks.push({ code: 'E3', label: 'Capture date', result: 'PASS', detail: `Captured ${fmt(photo.exifDate)}, after the complaint was reported.` });
  }
  return checks;
}
