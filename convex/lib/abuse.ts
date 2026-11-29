import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { fail } from './permissions';
import { awardXp, reawardKey, reverseXp } from './xp';

export const DAY = 24 * 3600_000;

export type PenaltyStep = { offence: number; penalty: 'warning' | 'suspension' | 'permanent_review'; days: number };

/** Initial proposed policy. Admins can change it; the stored row always wins. */
export const DEFAULT_POLICY: PenaltyStep[] = [
  { offence: 1, penalty: 'warning', days: 0 },
  { offence: 2, penalty: 'suspension', days: 7 },
  { offence: 3, penalty: 'suspension', days: 30 },
  { offence: 4, penalty: 'suspension', days: 90 },
  { offence: 5, penalty: 'permanent_review', days: 0 },
];

/** Only these classifications are confirmed misuse and count as offences. */
export const FAKE = ['false', 'spam'] as const;
export const isFake = (m: string | undefined) => m === 'false' || m === 'spam';

export async function policy(ctx: QueryCtx): Promise<PenaltyStep[]> {
  const row = await ctx.db.query('penaltyPolicy').first();
  return (row?.steps ?? DEFAULT_POLICY).slice().sort((a, b) => a.offence - b.offence);
}

/** The step for the n-th confirmed offence: the highest configured step at or below n. */
export function stepFor(steps: PenaltyStep[], n: number): PenaltyStep | null {
  let found: PenaltyStep | null = null;
  for (const s of steps) if (s.offence <= n) found = s;
  return found;
}

/**
 * Restricting sanction in force right now. Expiry is evaluated against the server clock on every
 * call, so permissions come back automatically when a suspension ends; no job has to run.
 */
export async function activeSanction(ctx: QueryCtx, userId: Id<'users'>): Promise<Doc<'sanctions'> | null> {
  const now = Date.now();
  const rows = await ctx.db.query('sanctions').withIndex('by_user', (q) => q.eq('userId', userId)).collect();
  const live = rows.filter((s) => s.status === 'active' && s.kind !== 'warning' && (s.endsAt === undefined || s.endsAt > now));
  // A review hold (no end date) outranks a dated suspension; otherwise the one ending last.
  return live.sort((a, b) => (b.endsAt ?? Infinity) - (a.endsAt ?? Infinity))[0] ?? null;
}

export function describe(s: Doc<'sanctions'>) {
  if (s.kind === 'permanent_review') return 'Your account is suspended pending a permanent-suspension review';
  return `Your account is suspended until ${new Date(s.endsAt!).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })}`;
}

/** Server-side gate for reporting, voting and redeeming. Viewing the account and appealing stay open. */
export async function assertNotRestricted(ctx: QueryCtx, userId: Id<'users'>, action: string) {
  const s = await activeSanction(ctx, userId);
  if (s) fail(`${describe(s)}, so you cannot ${action}. Reason: ${s.reason} You can still view your account and submit an appeal.`);
}

export async function userAudit(ctx: MutationCtx, actorId: Id<'users'> | 'system', userId: Id<'users'>, action: string, note: string, complaintId?: Id<'complaints'>) {
  await ctx.db.insert('auditLogs', { actorId, action, userId, complaintId, note, at: Date.now() });
}

async function notify(ctx: MutationCtx, userId: Id<'users'>, title: string, body: string) {
  await ctx.db.insert('notifications', { userId, kind: 'account', title, body, read: false, at: Date.now() });
}

/** Unreversed credit for a base key (handles re-credits `<key>#n`). */
async function liveKey(ctx: QueryCtx, base: string): Promise<string | null> {
  let found: string | null = null;
  for (let i = 1; i < 50; i++) {
    const k = i === 1 ? base : `${base}#${i}`;
    if (!(await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', k)).first())) break;
    found = (await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', `reverse:${k}`)).first()) ? null : k;
  }
  return found;
}

/**
 * Records a confirmed fake report, reverses XP the reporter earned from it and applies the configured
 * penalty for their n-th active offence. Idempotent per complaint.
 */
export async function recordOffence(ctx: MutationCtx, c: Doc<'complaints'>, classification: 'false' | 'spam', reason: string, adminId: Id<'users'>, prev: { moderation?: string; evidenceAccepted?: boolean }) {
  const existing = (await ctx.db.query('offences').withIndex('by_complaint', (q) => q.eq('complaintId', c._id)).collect()).find((o) => o.status === 'active');
  if (existing) return existing._id;
  const reversed: { base: string; activity: Doc<'xpEvents'>['activity'] }[] = [];
  for (const base of [`genuine:${c._id}`, `evidence:${c._id}`, `fixed:${c._id}`]) {
    const k = await liveKey(ctx, base);
    if (!k) continue;
    const ev = (await ctx.db.query('xpEvents').withIndex('by_key', (q) => q.eq('key', k)).first())!;
    if (await reverseXp(ctx, k, `Reversed: ${c.code} confirmed as a ${classification === 'spam' ? 'spam' : 'false or misleading'} report.`, adminId)) reversed.push({ base, activity: ev.activity });
  }
  const prior = (await ctx.db.query('offences').withIndex('by_user', (q) => q.eq('userId', c.reporterId)).collect()).filter((o) => o.status === 'active').length;
  const n = prior + 1;
  const step = stepFor(await policy(ctx), n);
  const now = Date.now();
  const id = await ctx.db.insert('offences', {
    userId: c.reporterId, complaintId: c._id, complaintCode: c.code, classification, number: n, reason, byAdmin: adminId, at: now, status: 'active',
    penalty: step?.penalty ?? 'warning', reversedXp: reversed, prevModeration: prev.moderation, prevEvidenceAccepted: prev.evidenceAccepted,
  });
  const kind = step?.penalty ?? 'warning';
  const endsAt = kind === 'suspension' ? now + step!.days * DAY : undefined;
  await ctx.db.insert('sanctions', {
    userId: c.reporterId, kind, offenceId: id, reason: `Confirmed fake report ${c.code} (offence ${n}): ${reason}`, startsAt: now, endsAt, byAdmin: adminId, status: 'active',
    history: [{ at: now, by: adminId, action: 'issued', note: kind === 'suspension' ? `${step!.days}-day suspension` : kind === 'warning' ? 'Warning' : 'Held for permanent-suspension review' }],
  });
  await userAudit(ctx, adminId, c.reporterId, 'offence_confirmed', `${c.code} confirmed ${classification}; offence ${n}; penalty ${kind}${endsAt ? ` (${step!.days} days)` : ''}; ${reversed.length} XP entries reversed. ${reason}`, c._id);
  await notify(ctx, c.reporterId, kind === 'warning' ? 'Warning issued' : 'Account suspended',
    `${c.code} was confirmed as a ${classification === 'spam' ? 'spam' : 'false or misleading'} report. ${kind === 'warning' ? 'This is a warning; further confirmed fake reports lead to suspension.' : kind === 'suspension' ? `Reporting, verifying, XP and redemptions are paused for ${step!.days} days.` : 'Your account is held for a permanent-suspension review.'} You can appeal from Account standing.`);
  return id;
}

/** Undoes an offence that was wrong: lifts its sanction, restores reversed XP and the earlier classification. */
export async function overturnOffence(ctx: MutationCtx, o: Doc<'offences'>, adminId: Id<'users'>, why: string, restore = true) {
  if (o.status !== 'active') return;
  const now = Date.now();
  await ctx.db.patch(o._id, { status: 'overturned', overturnedAt: now, overturnedBy: adminId, overturnReason: why });
  for (const s of await ctx.db.query('sanctions').withIndex('by_offence', (q) => q.eq('offenceId', o._id)).collect())
    if (s.status === 'active') await ctx.db.patch(s._id, { status: 'lifted', liftedAt: now, liftedBy: adminId, history: [...s.history, { at: now, by: adminId, action: 'lifted', note: why }] });
  // When a moderator reclassifies directly, the new classification and its XP rules apply instead.
  const c = restore ? await ctx.db.get(o.complaintId) : null;
  if (c && isFake(c.moderation)) {
    const back = (o.prevModeration ?? 'pending') as Doc<'complaints'>['moderation'];
    await ctx.db.patch(c._id, { moderation: isFake(back) ? 'pending' : back, evidenceAccepted: o.prevEvidenceAccepted, moderationNote: `Fake classification overturned: ${why}`, moderatedBy: adminId, moderatedAt: now, updatedAt: now });
  }
  const fresh = c ? await ctx.db.get(c._id) : null;
  for (const r of restore ? o.reversedXp : []) {
    const key = await reawardKey(ctx, r.base);
    if (key && r.activity !== 'adjustment') await awardXp(ctx, { userId: o.userId, key, activity: r.activity, reason: `Restored after overturned penalty on ${o.complaintCode}.`, complaint: fresh ?? undefined, actorId: adminId });
  }
  await userAudit(ctx, adminId, o.userId, 'offence_overturned', `Offence on ${o.complaintCode} overturned; sanction lifted; ${o.reversedXp.length} XP entries restored. ${why}`, o.complaintId);
  await notify(ctx, o.userId, 'Penalty reversed', `The fake-report finding on ${o.complaintCode} was overturned. Related restrictions were lifted and XP restored.`);
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f ]/g, ' ').split(/\s+/).filter((w) => w.length > 2));
function jaccard(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / (a.size + b.size - n);
}
function hamming(a: string, b: string) {
  let d = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

/**
 * Automated review signals. They only flag a complaint for a moderator; they never classify it,
 * change XP or restrict the reporter.
 */
export async function detectSignals(ctx: QueryCtx, userId: Id<'users'>, draft: { title: string; description: string; category: string; latitude: number; longitude: number; photoId?: Id<'photos'> }) {
  const now = Date.now();
  const mine = (await ctx.db.query('complaints').withIndex('by_reporter', (q) => q.eq('reporterId', userId)).order('desc').take(30));
  const flags: string[] = [];
  const recent = mine.filter((c) => c.createdAt > now - 30 * 60_000).length;
  if (recent >= 3) flags.push(`Burst: ${recent + 1} reports from this account within 30 minutes.`);
  const text = `${draft.title} ${draft.description}`;
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const same = mine.find((c) => norm(`${c.title} ${c.description}`) === norm(text));
  if (same) flags.push(`Identical text to this account's earlier report ${same.code}.`);
  else {
    const w = words(text);
    const near = mine.find((c) => jaccard(w, words(`${c.title} ${c.description}`)) >= 0.75);
    if (near) flags.push(`Description very similar to this account's earlier report ${near.code}.`);
  }
  if (draft.photoId) {
    const p = await ctx.db.get(draft.photoId);
    if (p) {
      const reused = (await ctx.db.query('photos').withIndex('by_attached', (q) => q.eq('attached', true)).collect()).find((x) => x._id !== p._id && (x.fileSha256 === p.fileSha256 || (x.uploadedBy === userId && x.purpose === 'report' && hamming(x.aHash, p.aHash) <= 5)));
      if (reused) flags.push(reused.uploadedBy === userId ? 'Photo reused from this account\'s earlier report.' : 'Photo identical to one already stored by another account.');
    }
  }
  // Probable genuine duplicate (someone else already reported it nearby). Moderators can mark Duplicate without penalty.
  const around = await ctx.db.query('complaints').withIndex('by_createdAt', (q) => q.gt('createdAt', now - 30 * DAY)).collect();
  const dup = around.find((c) => c.reporterId !== userId && c.category === draft.category && c.latitude !== undefined && Math.abs(c.latitude - draft.latitude) < 0.001 && Math.abs(c.longitude! - draft.longitude) < 0.001);
  if (dup) flags.push(`Possible duplicate of ${dup.code} reported nearby (likely unaware, not misuse).`);
  return flags;
}
