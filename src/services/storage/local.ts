import type { AppData } from '../../types';

export const DATA_KEY = 'saboot.data.v1';
export const SESSION_KEY = 'saboot.session.v1';
export const DATA_VERSION = 1;

export function storageAvailable(): boolean {
  try {
    const k = '__saboot_probe__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function safeParse<T>(raw: string | null, guard: (v: unknown) => v is T): T | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return guard(v) ? v : null;
  } catch {
    return null;
  }
}

export function isAppData(v: unknown): v is AppData {
  if (!v || typeof v !== 'object') return false;
  const d = v as Partial<AppData>;
  return (
    d.version === DATA_VERSION &&
    Array.isArray(d.users) &&
    Array.isArray(d.complaints) &&
    Array.isArray(d.verifications) &&
    !!d.photos &&
    typeof d.photos === 'object' &&
    !!d.confidence
  );
}

/** Drops malformed complaint records instead of crashing the app. */
export function sanitize(d: AppData): AppData {
  const complaints = d.complaints.filter(
    (c) => c && typeof c.id === 'string' && typeof c.title === 'string' && typeof c.status === 'string' && Array.isArray(c.timeline),
  ).map((c) => ({ ...c, evidence: Array.isArray(c.evidence) ? c.evidence : [], escalations: Array.isArray(c.escalations) ? c.escalations : [] }));
  return { ...d, complaints, verifications: d.verifications.filter((v) => v && typeof v.userId === 'string') };
}

export function loadData(): AppData | null {
  try {
    const d = safeParse(localStorage.getItem(DATA_KEY), isAppData);
    return d ? sanitize(d) : null;
  } catch {
    return null;
  }
}

export type SaveError = 'quota' | 'unavailable';

export function saveData(d: AppData): SaveError | null {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(d));
    return null;
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22)) return 'quota';
    return 'unavailable';
  }
}

export function loadSession(): string | null {
  try {
    const s = safeParse(localStorage.getItem(SESSION_KEY), (v): v is { userId: string } => !!v && typeof (v as { userId?: unknown }).userId === 'string');
    return s?.userId ?? null;
  } catch {
    return null;
  }
}

export function saveSession(userId: string | null) {
  try {
    if (userId) localStorage.setItem(SESSION_KEY, JSON.stringify({ userId }));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* session falls back to memory */
  }
}
