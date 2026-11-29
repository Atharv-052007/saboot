import type { Area, Category, Complaint } from '../../types';
import { AREAS, CATEGORIES } from '../../data/seed';
import { isOverdue, isUnresolved } from '../verification/verdict';

const DAY = 86_400_000;
export const EXPIRY_DAYS = 90;

export function isExpired(c: Complaint, now = Date.now()) {
  return isUnresolved(c.status) && now - new Date(c.createdAt).getTime() > EXPIRY_DAYS * DAY;
}

export interface AreaStats {
  area: Area;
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
  return AREAS.map((a) => areaStats(all, a, now)).sort((x, y) => y.unresolved - x.unresolved);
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
