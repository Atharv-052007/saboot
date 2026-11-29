import { ConvexError } from 'convex/values';
import { convexAuth } from '@convex-dev/auth/server';
import { Password } from '@convex-dev/auth/providers/Password';
import type { MutationCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';

const DEMO_DOMAIN = '@demo.saboot';

/** Emails that become admins on first sign-up. Set only via the Convex dashboard / CLI. */
function bootstrapAdmins(): string[] {
  return (process.env.SABOOT_ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      // Only email and name are accepted from the client. Role is never read from sign-up input.
      profile(params): { email: string } & Record<string, string> {
        const email = String(params.email ?? '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) throw new ConvexError('Enter a valid email address.');
        if (params.flow === 'signUp') {
          if (email.endsWith(DEMO_DOMAIN)) throw new ConvexError('This email domain is reserved for demo accounts.');
          const name = String(params.name ?? '').trim();
          if (name.length < 2 || name.length > 60) throw new ConvexError('Enter your name (2 to 60 characters).');
          return { email, name };
        }
        return { email };
      },
      validatePasswordRequirements(password) {
        if (password.length < 8 || password.length > 128) throw new ConvexError('Use a password of at least 8 characters.');
      },
    }),
  ],
  callbacks: {
    async afterUserCreatedOrUpdated(rawCtx, { userId, existingUserId }) {
      if (existingUserId) return;
      const ctx = rawCtx as unknown as MutationCtx;
      const id = userId as Id<'users'>;
      const user = await ctx.db.get(id);
      if (!user || user.role) return;
      const isAdmin = !!user.email && bootstrapAdmins().includes(user.email.toLowerCase());
      await ctx.db.patch(id, {
        role: isAdmin ? 'admin' : 'community',
        affiliation: isAdmin ? 'SABOOT operations' : 'Community member',
        accountStatus: 'active',
        profileCreatedAt: Date.now(),
      });
      await ctx.db.insert('auditLogs', { actorId: 'system', action: 'user_created', note: `Account created with role ${isAdmin ? 'admin' : 'community'}.`, at: Date.now() });
    },
  },
});
