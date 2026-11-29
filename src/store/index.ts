import { useSyncExternalStore } from 'react';
import type { Id } from '../../convex/_generated/dataModel';
import { api } from '../../convex/_generated/api';
import type { AppData, Category, Photo, Result, Status, User, Vote } from '../types';
import { areaLabel, type PinnedLocation } from '../services/geo/pin';
import { convex, errorMessage } from '../lib/convex';
import { dataUrlToBlob, processUrl } from '../services/hashing/image';
import { DEMO_PHOTOS } from '../data/seed';

/**
 * Client view of server state. `data` is a live mirror of the `dashboard.snapshot` query;
 * every write goes through a Convex mutation that re-checks permissions on the server.
 */
interface State {
  /** Auth state is known. */
  ready: boolean;
  /** Signed in and waiting for the first snapshot. */
  syncing: boolean;
  data: AppData | null;
  userId: string | null;
  error: string | null;
}

let state: State = { ready: false, syncing: false, data: null, userId: null, error: null };
const listeners = new Set<() => void>();
const busy = new Set<string>();

function set(p: Partial<State>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}

export function getState() {
  return state;
}

/** Called by the sync bridge in App with the latest auth + query state. */
export function applyServerState(p: Partial<State>) {
  set(p);
}

export function currentUser(s: State = state): User | null {
  return s.data?.users.find((u) => u.id === s.userId) ?? null;
}

async function guarded<T>(key: string, fn: () => Promise<T>): Promise<Result<T>> {
  if (busy.has(key)) return { ok: false, error: 'This action is already being processed.' };
  busy.add(key);
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  } finally {
    busy.delete(key);
  }
}

type Purpose = 'report' | 'repair' | 'demo' | 'case' | 'appeal';

/** Uploads a processed photo to Convex storage and registers its fingerprints. */
async function uploadPhoto(photo: Photo, purpose: Purpose): Promise<Id<'photos'>> {
  const url = await convex.mutation(api.storage.generateUploadUrl, {});
  const blob = await dataUrlToBlob(photo.dataUrl);
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
  if (!res.ok) throw new Error('Photo upload failed. Check your connection and try again.');
  const { storageId } = (await res.json()) as { storageId: Id<'_storage'> };
  return convex.mutation(api.storage.registerPhoto, {
    storageId,
    sha256: photo.sha256,
    aHash: photo.aHash,
    exifDate: photo.exifDate ? Date.parse(photo.exifDate) : undefined,
    fileName: photo.fileName,
    width: photo.width,
    height: photo.height,
    purpose,
  });
}

// ---------- complaints ----------
export interface NewComplaint {
  title: string;
  category: Category;
  description: string;
  landmark: string;
  observedAt: string;
  anonymous: boolean;
  photo: Photo | null;
  /** Confirmed incident pin from the map. */
  pin: PinnedLocation | null;
}

/** Instant form feedback. The server applies the same rules again. */
export function validateNewComplaint(f: NewComplaint): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.title.trim().length < 6) e.title = 'Give a short title of at least 6 characters.';
  if (f.title.length > 90) e.title = 'Keep the title under 90 characters.';
  if (f.description.trim().length < 15) e.description = 'Describe the problem in at least 15 characters.';
  if (!f.pin) e.pin = 'Pin the location of the problem on the map and press Confirm Location.';
  if (!f.category) e.category = 'Choose a category.';
  const obs = new Date(f.observedAt).getTime();
  if (!f.observedAt || isNaN(obs)) e.observedAt = 'Enter when you saw the problem.';
  else if (obs > Date.now() + 5 * 60_000) e.observedAt = 'The date cannot be in the future.';
  if (!f.photo && f.category !== 'Harassment hotspot') e.photo = 'A photo is required for infrastructure issues.';
  return e;
}

export function reportComplaint(f: NewComplaint): Promise<Result<string>> {
  return guarded('report', async () => {
    const photoId = f.photo ? await uploadPhoto(f.photo, 'report') : undefined;
    const pin = f.pin!;
    const a = pin.address;
    const s = (v: string | null | undefined) => v ?? undefined;
    return convex.mutation(api.complaints.create, {
      title: f.title,
      category: f.category,
      description: f.description,
      area: areaLabel(pin),
      landmark: f.landmark,
      observedAt: new Date(f.observedAt).getTime(),
      anonymous: f.anonymous,
      photoId,
      latitude: pin.lat,
      longitude: pin.lng,
      locationAccuracy: pin.accuracy,
      location: {
        district: s(a?.district), city: s(a?.city), taluka: s(a?.taluka), locality: s(a?.locality),
        formattedAddress: s(a?.formattedAddress), selectedAt: Date.parse(pin.selectedAt), source: pin.source,
      },
    });
  });
}

export function authorityUpdate(code: string, to: Status, note: string): Promise<Result<null>> {
  return guarded(`upd:${code}`, () => convex.mutation(api.complaints.authorityUpdate, { code, to, note }));
}

export function submitEvidence(code: string, photo: Photo, notes: string): Promise<Result<unknown>> {
  return guarded(`ev:${code}`, async () => {
    const photoId = await uploadPhoto(photo, 'repair');
    return convex.mutation(api.evidence.submit, { code, photoId, notes });
  });
}

export function submitVerification(code: string, vote: Vote, comment: string): Promise<Result<Status>> {
  return guarded(`vote:${code}`, () => convex.mutation(api.verifications.submit, { code, vote, comment }));
}

export function escalate(code: string, reason: string): Promise<Result<number>> {
  return guarded(`esc:${code}`, () => convex.mutation(api.escalation.escalate, { code, reason }));
}

export type ModerationDecision = 'genuine' | 'duplicate' | 'insufficient' | 'false' | 'spam' | 'rejected';

export function moderateComplaint(code: string, decision: ModerationDecision, evidenceUseful: boolean, note: string, duplicateOf?: string): Promise<Result<null>> {
  return guarded(`mod:${code}`, () => convex.mutation(api.moderation.moderateComplaint, { code, decision, evidenceUseful, note, duplicateOf: duplicateOf || undefined }));
}

// ---------- abuse prevention ----------
export function submitAppeal(target: { offenceId?: string; sanctionId?: string }, explanation: string, photo: Photo | null): Promise<Result<unknown>> {
  return guarded('appeal', async () => {
    const photoId = photo ? await uploadPhoto(photo, 'appeal') : undefined;
    return convex.mutation(api.abuse.submitAppeal, { offenceId: target.offenceId as Id<'offences'> | undefined, sanctionId: target.sanctionId as Id<'sanctions'> | undefined, explanation, photoId });
  });
}
export const abuseAdmin = {
  warn: (userId: string, reason: string) => guarded(`warn:${userId}`, () => convex.mutation(api.abuse.issueWarning, { userId: userId as Id<'users'>, reason })),
  suspend: (userId: string, days: number, reason: string) => guarded(`susp:${userId}`, () => convex.mutation(api.abuse.suspend, { userId: userId as Id<'users'>, days, reason })),
  extend: (sanctionId: string, days: number, reason: string) => guarded(`ext:${sanctionId}`, () => convex.mutation(api.abuse.extendSuspension, { sanctionId: sanctionId as Id<'sanctions'>, days, reason })),
  reinstate: (userId: string, reason: string) => guarded(`rein:${userId}`, () => convex.mutation(api.abuse.reinstate, { userId: userId as Id<'users'>, reason })),
  reviewAppeal: (id: string, decision: 'under_review' | 'approved' | 'rejected', note: string) => guarded(`appeal:${id}`, () => convex.mutation(api.abuse.reviewAppeal, { id: id as Id<'appeals'>, decision, note })),
  setPolicy: (steps: { offence: number; penalty: 'warning' | 'suspension' | 'permanent_review'; days: number }[], reason: string) => guarded('policy', () => convex.mutation(api.abuse.setPolicy, { steps, reason })),
};

export function markExplanationHelpful(verificationId: string): Promise<Result<null>> {
  return guarded(`help:${verificationId}`, () => convex.mutation(api.moderation.markExplanationHelpful, { verificationId: verificationId as Id<'verifications'> }));
}

export function submitCaseEvidence(code: string, note: string, photo: Photo | null): Promise<Result<null>> {
  return guarded(`case:${code}`, async () => {
    const photoId = photo ? await uploadPhoto(photo, 'case') : undefined;
    return convex.mutation(api.moderation.submitCaseEvidence, { code, note, photoId });
  });
}

export function reviewCaseEvidence(id: string, accept: boolean, note: string): Promise<Result<null>> {
  return guarded(`rev:${id}`, () => convex.mutation(api.moderation.reviewCaseEvidence, { id: id as Id<'caseEvidence'>, accept, note }));
}

export function recordConfidence(helpful: boolean): Promise<Result<boolean>> {
  return guarded('feedback', () => convex.mutation(api.dashboard.recordFeedback, { helpful }));
}

export function setUserRole(userId: string, role: User['role'], affiliation?: string): Promise<Result<null>> {
  return guarded(`role:${userId}`, () => convex.mutation(api.users.setRole, { userId: userId as Id<'users'>, role, affiliation }));
}

export function setUserStatus(userId: string, status: 'active' | 'suspended'): Promise<Result<null>> {
  return guarded(`status:${userId}`, () => convex.mutation(api.users.setStatus, { userId: userId as Id<'users'>, status }));
}

/** Fingerprints and uploads the bundled demo photos, then asks the server to rebuild demo records. */
export function resetDemo(): Promise<Result<number>> {
  return guarded('reset', async () => {
    const photos: { key: string; photoId: Id<'photos'> }[] = [];
    for (const [key, url] of Object.entries(DEMO_PHOTOS)) {
      const p = await processUrl(url, key, 'demo', new Date().toISOString());
      photos.push({ key, photoId: await uploadPhoto(p, 'demo') });
    }
    return convex.mutation(api.demo.reset, { photos });
  });
}
