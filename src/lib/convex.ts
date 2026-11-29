import { ConvexReactClient } from 'convex/react';
import { ConvexError } from 'convex/values';

const url = import.meta.env.VITE_CONVEX_URL as string | undefined;

/** Set when the frontend was built without a backend URL, so the UI can explain instead of crashing. */
export const missingBackend = !url;

export const convex = new ConvexReactClient(url ?? 'https://missing-convex-url.invalid');

/** Converts any thrown value into a message that is safe to show. */
export function errorMessage(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (e instanceof ConvexError) return typeof e.data === 'string' ? e.data : fallback;
  if (e instanceof Error) {
    const m = e.message;
    if (/InvalidAccountId|InvalidSecret|Invalid credentials/i.test(m)) return 'Email or password is incorrect.';
    if (/already exists/i.test(m)) return 'An account with this email already exists. Sign in instead.';
    if (/TooManyFailedAttempts/i.test(m)) return 'Too many failed attempts. Wait a few minutes and try again.';
    if (/Failed to fetch|NetworkError|connection/i.test(m)) return 'Could not reach the server. Check your connection and try again.';
    // Server errors are prefixed by Convex and may contain internals; show them generically.
    if (m.startsWith('[CONVEX') || m.includes('Server Error')) {
      const inner = m.match(/Uncaught ConvexError: (.+?)(\n|$)/);
      return inner ? inner[1] : fallback;
    }
    return m || fallback;
  }
  return fallback;
}
