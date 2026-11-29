import type { Area, Category, Complaint } from '../../types';
import { CATEGORIES } from '../../data/seed';
import { isOverdue, isUnresolved } from '../verification/verdict';

const DAY = 86_400_000;
export const EXPIRY_DAYS = 90;

/** Areas present in the data, most-reported first. Replaces the old fixed list of five localities. */
export function areasOf(all: Complaint[]): Area[] {
  const n = new Map<string, number>();
  for (const c of all) n.set(c.area, (n.get(c.area) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([a]) => a);
}

/** Districts present in the data. Complaints without a resolved district are grouped as "Unknown district". */
export function districtsOf(all: Complaint[]): string[] {
  return [...new Set(all.map((c) => c.district ?? c.location?.district ?? 'Unknown district'))].sort();
}

export const districtOf = (c: Complaint) => c.district ?? c.location?.district ?? 'Unknown district';

export function isExpired(c: Complaint, now = Date.now()) {
  return isUnresolved(c.status) && now - new Date(c.createdAt).getTime() > EXPIRY_DAYS * DAY;
}

export interface AreaStats {
  area: Area;
  district: string;
  total: number;
  unresolved: number;
  verified: number;
  disputed: number;
  notVerified: number;
  overdue: number;
  expired: number;
}

export function areaStats(all: Complaint[], area: Area, now = Date.now()): AreaStats {
  const cs = all.filter((c) => c.area === area);
  const live = cs.filter((c) => !isExpired(c, now));
  return {
    area,
    district: cs[0] ? districtOf(cs[0]) : 'Unknown district',
    total: live.length,
    unresolved: live.filter((c) => isUnresolved(c.status)).length,
    verified: live.filter((c) => c.status === 'VERIFIED_FIXED').length,
    disputed: live.filter((c) => c.status === 'DISPUTED').length,
    notVerified: live.filter((c) => c.status === 'NOT_VERIFIED').length,
    overdue: live.filter((c) => isOverdue(c, now)).length,
    expired: cs.length - live.length,
  };
}

export function corridorTable(all: Complaint[], now = Date.now()) {
  return areasOf(all).map((a) => areaStats(all, a, now)).sort((x, y) => y.unresolved - x.unresolved || y.total - x.total);
}

export function areaInsights(all: Complaint[], area: Area, now = Date.now()) {
  const cs = all.filter((c) => c.area === area);
  const live = cs.filter((c) => !isExpired(c, now));
  const byCat = CATEGORIES.map((cat) => {
    const items = live.filter((c) => c.category === cat);
    const recent = cs.filter((c) => c.category === cat && now - new Date(c.createdAt).getTime() <= 90 * DAY);
    return { category: cat as Category, count: items.length, unresolved: items.filter((c) => isUnresolved(c.status)).length, recurring: recent.length >= 3 };
  })
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
  return {
    stats: areaStats(all, area, now),
    byCategory: byCat,
    unresolved: live.filter((c) => isUnresolved(c.status)),
    recentlyVerified: live.filter((c) => c.status === 'VERIFIED_FIXED' && c.verifiedAt && now - new Date(c.verifiedAt).getTime() <= 30 * DAY),
    expired: cs.filter((c) => isExpired(c, now)),
  };
}
