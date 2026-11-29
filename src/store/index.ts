import { useSyncExternalStore } from 'react';
import type { AppData, Area, Category, Complaint, Photo, Result, Status, User, Vote } from '../types';
import { loadData, loadSession, saveData, saveSession, storageAvailable } from '../services/storage/local';
import { AUTHORITY_TRANSITIONS, canEscalate, canSubmitEvidence, canVerify, computeVerdict, latestEvidence, votesForRound } from '../services/verification/verdict';
import { evidenceChecks } from '../services/evidence/checks';
import { buildSeed, DEPARTMENT_FOR, SLA_HOURS, SYSTEM_USER, authorityFor } from '../data/seed';

interface State {
  ready: boolean;
  data: AppData | null;
  userId: string | null;
  persistent: boolean;
  error: string | null;
}

let state: State = { ready: false, data: null, userId: null, persistent: true, error: null };
const listeners = new Set<() => void>();
const busy = new Set<string>();

function emit() {
  listeners.forEach((l) => l());
}
function set(p: Partial<State>) {
  state = { ...state, ...p };
  emit();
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

export async function init() {
  const persistent = storageAvailable();
  let data = persistent ? loadData() : null;
  if (!data) {
    try {
      data = await buildSeed();
      if (persistent) saveData(data);
    } catch {
      set({ ready: true, error: 'Demo data could not be loaded.', persistent });
      return;
    }
  }
  const sid = loadSession();
  set({ ready: true, data, persistent, userId: sid && data.users.some((u) => u.id === sid) ? sid : null });
}

/** Applies a mutation; rolls back if it cannot be persisted so no data is silently lost. */
function commit(next: AppData): Result {
  if (state.persistent) {
    const err = saveData(next);
    if (err === 'quota') return { ok: false, error: 'Browser storage is full. Remove some photos or reset the demo data, then try again. Nothing was saved.' };
    if (err) return { ok: false, error: 'Browser storage is unavailable. Your change was not saved.' };
  }
  set({ data: next });
  return { ok: true, value: undefined };
}

function guard<T>(key: string, fn: () => Result<T>): Result<T> {
  if (busy.has(key)) return { ok: false, error: 'This action is already being processed.' };
  busy.add(key);
  try {
    return fn();
  } finally {
    busy.delete(key);
  }
}

export function currentUser(s: State = state): User | null {
  return s.data?.users.find((u) => u.id === s.userId) ?? null;
}

const nid = (p: string) => `${p}_${crypto.randomUUID().slice(0, 10)}`;
const nowIso = () => new Date().toISOString();

function patchComplaint(d: AppData, id: string, fn: (c: Complaint) => Complaint): AppData {
  return { ...d, complaints: d.complaints.map((c) => (c.id === id ? fn(c) : c)) };
}

function withTransition(c: Complaint, to: Status, by: string, note: string): Complaint {
  return {
    ...c,
    status: to,
    timeline: [...c.timeline, { id: nid('t'), at: nowIso(), from: c.status, to, byUserId: by, note }],
  };
}

// ---------- auth ----------
export function login(email: string, password: string, expected: string): Result<User> {
  const u = state.data?.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
  if (!u || password !== expected) return { ok: false, error: 'Email or password is incorrect.' };
  saveSession(u.id);
  set({ userId: u.id });
  return { ok: true, value: u };
}
export function loginAs(userId: string): Result<User> {
  const u = state.data?.users.find((x) => x.id === userId);
  if (!u) return { ok: false, error: 'Unknown demo account.' };
  saveSession(u.id);
  set({ userId: u.id });
  return { ok: true, value: u };
}
export function logout() {
  saveSession(null);
  set({ userId: null });
}

// ---------- complaints ----------
export interface NewComplaint {
  title: string;
  category: Category;
  description: string;
  area: Area;
  landmark: string;
  observedAt: string;
  anonymous: boolean;
  photo: Photo | null;
}

export function validateNewComplaint(f: NewComplaint): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.title.trim().length < 6) e.title = 'Give a short title of at least 6 characters.';
  if (f.title.length > 90) e.title = 'Keep the title under 90 characters.';
  if (f.description.trim().length < 15) e.description = 'Describe the problem in at least 15 characters.';
  if (!f.area) e.area = 'Choose an area.';
  if (!f.category) e.category = 'Choose a category.';
  const obs = new Date(f.observedAt).getTime();
  if (!f.observedAt || isNaN(obs)) e.observedAt = 'Enter when you saw the problem.';
  else if (obs > Date.now() + 5 * 60_000) e.observedAt = 'The date cannot be in the future.';
  if (!f.photo && f.category !== 'Harassment hotspot') e.photo = 'A photo is required for infrastructure issues.';
  return e;
}

export function reportComplaint(f: NewComplaint): Result<string> {
  return guard('report', () => {
    const d = state.data;
    const u = currentUser();
    if (!d || !u || u.role !== 'community') return { ok: false, error: 'Only community members can report issues.' };
    const errs = validateNewComplaint(f);
    if (Object.keys(errs).length) return { ok: false, error: Object.values(errs)[0] };
    const max = d.complaints.reduce((m, c) => Math.max(m, Number(c.id.replace(/\D/g, '')) || 0), 1000);
    const id = `SB-${max + 1}`;
    const createdAt = nowIso();
    const c: Complaint = {
      id, title: f.title.trim(), category: f.category, description: f.description.trim(), area: f.area, landmark: f.landmark.trim(),
      observedAt: new Date(f.observedAt).toISOString(), createdAt, reporterId: u.id, anonymous: f.anonymous, status: 'REPORTED',
      department: DEPARTMENT_FOR[f.category], assigneeId: null, assignedAt: null, slaHours: SLA_HOURS[f.category],
      beforePhotoId: f.photo?.id ?? null, evidence: [], escalations: [], verifiedAt: null, demo: false,
      timeline: [{ id: nid('t'), at: createdAt, from: null, to: 'REPORTED', byUserId: u.id, note: 'Complaint submitted by a community member.' }],
    };
    const photos = f.photo ? { ...d.photos, [f.photo.id]: f.photo } : d.photos;
    const r = commit({ ...d, complaints: [c, ...d.complaints], photos });
    return r.ok ? { ok: true, value: id } : r;
  });
}

export function authorityUpdate(id: string, to: Status, note: string): Result {
  return guard(`upd:${id}`, () => {
    const d = state.data;
    const u = currentUser();
    const c = d?.complaints.find((x) => x.id === id);
    if (!d || !c) return { ok: false, error: 'Complaint not found.' };
    if (!u || u.role !== 'authority') return { ok: false, error: 'Only the authority can update work status.' };
    if (c.department !== u.affiliation) return { ok: false, error: `This complaint belongs to ${c.department}.` };
    if (!(AUTHORITY_TRANSITIONS[c.status] ?? []).includes(to))
      return { ok: false, error: `An authority cannot move a complaint from ${c.status} to ${to}. Verdicts come only from community verification.` };
    let next = withTransition(c, to, u.id, note.trim() || (to === 'ASSIGNED' ? `Accepted by ${c.department}.` : 'Work started.'));
    if (to === 'ASSIGNED') next = { ...next, assigneeId: u.id, assignedAt: nowIso() };
    return commit(patchComplaint(d, id, () => next));
  });
}

export function submitEvidence(id: string, photo: Photo, notes: string): Result {
  return guard(`ev:${id}`, () => {
    const d = state.data;
    const u = currentUser();
    const c = d?.complaints.find((x) => x.id === id);
    if (!d || !c) return { ok: false, error: 'Complaint not found.' };
    const perm = canSubmitEvidence(c, u);
    if (!perm.ok) return perm;
    if (c.department !== u!.affiliation) return { ok: false, error: `This complaint belongs to ${c.department}.` };
    if (notes.trim().length < 10) return { ok: false, error: 'Describe the repair in at least 10 characters.' };
    // Checks run before the photo is stored, so it is never compared against itself.
    const checks = evidenceChecks(photo, c, d.complaints, d.photos);
    const ev = { id: nid('ev'), photoId: photo.id, notes: notes.trim(), submittedBy: u!.id, submittedAt: nowIso(), checks };
    const next = withTransition({ ...c, evidence: [...c.evidence, ev] }, 'PENDING_VERIFICATION', u!.id, `Repair evidence submitted: ${ev.notes}`);
    return commit({ ...patchComplaint(d, id, () => next), photos: { ...d.photos, [photo.id]: photo } });
  });
}

export function submitVerification(id: string, vote: Vote, comment: string): Result<Status> {
  return guard(`vote:${id}`, () => {
    const d = state.data;
    const u = currentUser();
    const c = d?.complaints.find((x) => x.id === id);
    if (!d || !c) return { ok: false, error: 'Complaint not found.' };
    const perm = canVerify(c, u, d.verifications);
    if (!perm.ok) return perm;
    const ev = latestEvidence(c)!;
    const v = { id: nid('v'), complaintId: id, evidenceId: ev.id, userId: u!.id, vote, comment: comment.trim().slice(0, 400), at: nowIso() };
    const verifications = [...d.verifications, v];
    const verdict = computeVerdict(ev.checks, votesForRound(c, verifications));
    let next = c;
    if (verdict.status !== c.status) {
      next = withTransition(c, verdict.status, SYSTEM_USER, `Verdict: ${verdict.reason}`);
      if (verdict.status === 'VERIFIED_FIXED') next = { ...next, verifiedAt: nowIso() };
    }
    const r = commit({ ...patchComplaint(d, id, () => next), verifications });
    return r.ok ? { ok: true, value: verdict.status } : r;
  });
}

export function escalate(id: string, reason: string): Result {
  return guard(`esc:${id}`, () => {
    const d = state.data;
    const u = currentUser();
    const c = d?.complaints.find((x) => x.id === id);
    if (!d || !c) return { ok: false, error: 'Complaint not found.' };
    const perm = canEscalate(c, u);
    if (!perm.ok) return perm;
    if (reason.trim().length < 10) return { ok: false, error: 'Give a reason of at least 10 characters.' };
    const e = { id: nid('x'), at: nowIso(), byUserId: u!.id, reason: reason.trim(), level: c.escalations.length + 1 };
    return commit(patchComplaint(d, id, (x) => ({ ...x, escalations: [...x.escalations, e] })));
  });
}

export function recordConfidence(yes: boolean): Result {
  const d = state.data;
  if (!d) return { ok: false, error: 'Data not loaded.' };
  return commit({ ...d, confidence: { yes: d.confidence.yes + (yes ? 1 : 0), no: d.confidence.no + (yes ? 0 : 1) } });
}

export async function resetDemo(): Promise<Result> {
  const u = currentUser();
  if (!u || u.role !== 'admin') return { ok: false, error: 'Only the platform admin can reset demo data.' };
  try {
    const seed = await buildSeed();
    return commit(seed);
  } catch {
    return { ok: false, error: 'Demo data could not be rebuilt.' };
  }
}

export { authorityFor };
