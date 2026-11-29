import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { vRole } from './lib/validators';
import { DEPARTMENTS } from '../src/data/catalog';
import { audit, clean, fail, requireRole } from './lib/permissions';

/** Admin-only role assignment. Users can never change their own role. */
export const setRole = mutation({
  args: { userId: v.id('users'), role: vRole, affiliation: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only the platform admin can change roles.');
    if (a.userId === admin._id) fail('You cannot change your own role.');
    const target = await ctx.db.get(a.userId);
    if (!target) fail('User not found.');
    if (!!admin.isDemo !== !!target.isDemo) fail(admin.isDemo ? 'Demo admins can only manage demo accounts.' : 'Demo accounts are managed by the demo provisioning script.');
    let affiliation: string;
    if (a.role === 'authority') {
      if (!(DEPARTMENTS as readonly string[]).includes(a.affiliation ?? '')) fail(`Choose a department: ${DEPARTMENTS.join(', ')}.`);
      affiliation = a.affiliation!;
    } else if (a.role === 'admin') affiliation = 'SABOOT operations';
    else affiliation = clean(a.affiliation ?? '', 60) || 'Community member';
    const before = target.role ?? 'community';
    await ctx.db.patch(a.userId, { role: a.role, affiliation });
    await audit(ctx, { actorId: admin._id, action: 'role_change', note: `${target.name ?? 'User'}: ${before} → ${a.role} (${affiliation}).` });
    return null;
  },
});

export const setStatus = mutation({
  args: { userId: v.id('users'), status: v.union(v.literal('active'), v.literal('suspended')) },
  handler: async (ctx, a) => {
    const admin = await requireRole(ctx, ['admin'], 'Only the platform admin can suspend accounts.');
    if (a.userId === admin._id) fail('You cannot suspend your own account.');
    const target = await ctx.db.get(a.userId);
    if (!target) fail('User not found.');
    if (!!admin.isDemo !== !!target.isDemo) fail('Demo admins can only manage demo accounts.');
    await ctx.db.patch(a.userId, { accountStatus: a.status });
    await audit(ctx, { actorId: admin._id, action: 'account_status', note: `${target.name ?? 'User'} set to ${a.status}.` });
    return null;
  },
});
