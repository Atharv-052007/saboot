import type { Status } from '../types';

export const STATUS_META: Record<Status, { label: string; tone: 'neutral' | 'accent' | 'ok' | 'bad' | 'warn'; short: string }> = {
  REPORTED: { label: 'Reported', tone: 'neutral', short: 'Reported' },
  ASSIGNED: { label: 'Assigned', tone: 'neutral', short: 'Assigned' },
  IN_PROGRESS: { label: 'In Progress', tone: 'accent', short: 'In progress' },
  PENDING_VERIFICATION: { label: 'Pending Community Verification', tone: 'accent', short: 'Awaiting verification' },
  VERIFIED_FIXED: { label: 'Verified Fixed', tone: 'ok', short: 'Verified fixed' },
  NOT_VERIFIED: { label: 'Closure Not Verified', tone: 'bad', short: 'Not verified' },
  DISPUTED: { label: 'Disputed', tone: 'warn', short: 'Disputed' },
};

export const STATUS_ORDER: Status[] = ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED', 'NOT_VERIFIED', 'DISPUTED'];

export function fmtDate(iso: string | null | undefined, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', withTime ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', year: 'numeric' });
}

export function relTime(iso: string, now = Date.now()) {
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  const fut = s < 0;
  const a = Math.abs(s);
  const v = a < 60 ? 'just now' : a < 3600 ? `${Math.floor(a / 60)} min` : a < 86400 ? `${Math.floor(a / 3600)} h` : `${Math.floor(a / 86400)} d`;
  if (v === 'just now') return v;
  return fut ? `in ${v}` : `${v} ago`;
}

export function toLocalInput(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}
