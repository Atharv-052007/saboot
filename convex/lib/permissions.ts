import { ConvexError } from 'convex/values';
import { getAuthUserId } from '@convex-dev/auth/server';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import type { Role, Status } from '../../src/types';

export type AppUser = Doc<'users'> & { role: Role; affiliation: string };

/** User-facing failure. The message is shown to the user as-is. */
export function fail(message: string): never {
  throw new ConvexError(message);
}

export async function currentUserOrNull(ctx: QueryCtx): Promise<AppUser | null> {
  const id = await getAuthUserId(ctx);
  if (!id) return null;
  const u = await ctx.db.get(id);
  if (!u || u.accountStatus === 'suspended') return null;
  return { ...u, role: u.role ?? 'community', affiliation: u.affiliation ?? 'Community member' };
}

export async function requireUser(ctx: QueryCtx): Promise<AppUser> {
  const id = await getAuthUserId(ctx);
  if (!id) fail('Sign in to continue.');
  const u = await ctx.db.get(id);
  if (!u) fail('Your account could not be found. Sign in again.');
  if (u.accountStatus === 'suspended') fail('This account is suspended.');
  return { ...u, role: u.role ?? 'community', affiliation: u.affiliation ?? 'Community member' };
}

export async function requireRole(ctx: QueryCtx, roles: Role[], message?: string): Promise<AppUser> {
  const u = await requireUser(ctx);
  if (!roles.includes(u.role)) fail(message ?? 'You do not have permission to do this.');
  return u;
}

/** Demo identities have a public password, so they are confined to demo records and vice versa. */
export function assertSameScope(user: AppUser, complaint: Doc<'complaints'>) {
  if (!!user.isDemo !== complaint.demo)
    fail(user.isDemo ? 'Demo accounts can only act on demo complaints.' : 'Demo complaints can only be changed by demo accounts.');
}

/**
 * Verification scope. Demo accounts (public password) must never influence real verdicts, but real
 * community members may verify demonstration records. Location, district or assignment are not required.
 */
export function assertCanVerifyScope(user: AppUser, complaint: Doc<'complaints'>) {
  if (user.isDemo && !complaint.demo) fail('Demo accounts cannot verify real complaints. Sign in with your own community account.');
}

export async function complaintByCode(ctx: QueryCtx, code: string): Promise<Doc<'complaints'>> {
  const c = await ctx.db.query('complaints').withIndex('by_code', (q) => q.eq('code', code)).unique();
  if (!c) fail('Complaint not found.');
  return c;
}

export async function latestEvidence(ctx: QueryCtx, complaintId: Id<'complaints'>) {
  return ctx.db.query('evidence').withIndex('by_complaint', (q) => q.eq('complaintId', complaintId)).order('desc').first();
}

/** Fixed-window limiter stored in the database. */
export async function rateLimit(ctx: MutationCtx, key: string, max: number, windowMs: number) {
  const now = Date.now();
  const row = await ctx.db.query('rateLimits').withIndex('by_key', (q) => q.eq('key', key)).unique();
  if (!row) {
    await ctx.db.insert('rateLimits', { key, windowStart: now, count: 1 });
    return;
  }
  if (now - row.windowStart > windowMs) {
    await ctx.db.patch(row._id, { windowStart: now, count: 1 });
    return;
  }
  if (row.count >= max) fail('Too many requests in a short time. Please wait a few minutes and try again.');
  await ctx.db.patch(row._id, { count: row.count + 1 });
}

export async function audit(
  ctx: MutationCtx,
  entry: { actorId: Id<'users'> | 'system'; action: string; complaintId?: Id<'complaints'>; previousState?: Status; newState?: Status; note: string; at?: number },
) {
  await ctx.db.insert('auditLogs', { ...entry, at: entry.at ?? Date.now() });
}

/** Moves a complaint to a new status and records the transition in the audit log. */
export async function transition(ctx: MutationCtx, c: Doc<'complaints'>, to: Status, actorId: Id<'users'> | 'system', note: string, patch: Partial<Doc<'complaints'>> = {}) {
  const now = Date.now();
  await ctx.db.patch(c._id, { ...patch, status: to, updatedAt: now });
  await audit(ctx, { actorId, action: 'status_change', complaintId: c._id, previousState: c.status, newState: to, note, at: now });
}

export async function nextCounter(ctx: MutationCtx, name: string, start: number): Promise<number> {
  const row = await ctx.db.query('counters').withIndex('by_name', (q) => q.eq('name', name)).unique();
  if (!row) {
    await ctx.db.insert('counters', { name, value: start });
    return start;
  }
  await ctx.db.patch(row._id, { value: row.value + 1 });
  return row.value + 1;
}

export function clean(s: string, max: number) {
  return s.trim().replace(/\s+/g, ' ').slice(0, max);
}
