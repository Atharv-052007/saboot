import type { Complaint, EvidenceCheck, Photo } from '../../types';
import { hamming, NEAR_DUP_THRESHOLD } from './hamming';

export { NEAR_DUP_THRESHOLD };
const DAY = 86_400_000;

function fmt(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Builds the comparison set: the complaint's own before photo plus every stored photo
 * from other complaints. The new photo is never compared against itself.
 */
export function comparisonSet(newPhotoId: string, complaint: Complaint, complaints: Complaint[], photos: Record<string, Photo>) {
  const set: { photo: Photo; complaintId: string; role: string }[] = [];
  for (const c of complaints) {
    const ids: [string | null, string][] = [[c.beforePhotoId, 'report photo'], ...c.evidence.map((e) => [e.photoId, 'repair photo'] as [string, string])];
    for (const [pid, role] of ids) {
      if (!pid || pid === newPhotoId) continue;
      const p = photos[pid];
      if (p) set.push({ photo: p, complaintId: c.id, role: c.id === complaint.id ? `${role} of this complaint` : `${role} of ${c.id}` });
    }
  }
  return set;
}

/** Runs the supportive integrity checks on an after-repair photo. */
export function evidenceChecks(photo: Photo, complaint: Complaint, complaints: Complaint[], photos: Record<string, Photo>): EvidenceCheck[] {
  const set = comparisonSet(photo.id, complaint, complaints, photos);
  const checks: EvidenceCheck[] = [];

  const exact = set.find((s) => s.photo.sha256 === photo.sha256);
  checks.push(
    exact
      ? { code: 'E1', label: 'Exact duplicate', result: 'FAIL', detail: `SHA-256 identical to the ${exact.role}. The same image was submitted again.`, matchPhotoId: exact.photo.id, matchComplaintId: exact.complaintId }
      : { code: 'E1', label: 'Exact duplicate', result: 'PASS', detail: `SHA-256 matches none of ${set.length} stored photos.` },
  );

  if (exact) {
    checks.push({ code: 'E2', label: 'Visual similarity', result: 'INFO', detail: 'Skipped because the photo is an exact duplicate.' });
  } else {
    let best: { d: number; s: (typeof set)[number] } | null = null;
    for (const s of set) {
      const d = hamming(photo.aHash, s.photo.aHash);
      if (!best || d < best.d) best = { d, s };
    }
    if (best && best.d <= NEAR_DUP_THRESHOLD)
      checks.push({ code: 'E2', label: 'Visual similarity', result: 'FAIL', detail: `Looks almost identical to the ${best.s.role} (difference ${best.d}/64, threshold ${NEAR_DUP_THRESHOLD}). It may be a re-saved or edited copy.`, matchPhotoId: best.s.photo.id, matchComplaintId: best.s.complaintId, distance: best.d });
    else
      checks.push({ code: 'E2', label: 'Visual similarity', result: 'PASS', detail: best ? `Visually distinct from all stored photos (closest difference ${best.d}/64).` : 'No stored photos to compare against.', distance: best?.d });
  }

  const reported = new Date(complaint.createdAt).getTime();
  if (!photo.exifDate) {
    checks.push({ code: 'E3', label: 'Capture date', result: 'WARN', detail: 'No camera date in the photo metadata, so the capture date could not be checked.' });
  } else {
    const shot = new Date(photo.exifDate).getTime();
    const up = new Date(photo.uploadedAt).getTime();
    if (shot < reported - DAY / 24)
      checks.push({ code: 'E3', label: 'Capture date', result: 'FAIL', detail: `Camera date ${fmt(photo.exifDate)} is before the complaint was reported (${fmt(complaint.createdAt)}).` });
    else if (shot > up + DAY)
      checks.push({ code: 'E3', label: 'Capture date', result: 'WARN', detail: `Camera date ${fmt(photo.exifDate)} is later than the upload time. The device clock may be wrong.` });
    else checks.push({ code: 'E3', label: 'Capture date', result: 'PASS', detail: `Captured ${fmt(photo.exifDate)}, after the complaint was reported.` });
  }
  return checks;
}
