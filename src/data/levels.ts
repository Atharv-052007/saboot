/** Contributor levels. Display only; reward eligibility comes from the rewards catalogue in Convex. */
export const LEVELS = [
  { name: 'Observer', xp: 0 },
  { name: 'Reporter', xp: 100 },
  { name: 'Guardian', xp: 300 },
  { name: 'Protector', xp: 700 },
  { name: 'Community Champion', xp: 1500 },
  { name: 'Elite Guardian', xp: 3000 },
  { name: 'Super Guardian', xp: 5000 },
] as const;

export function levelFor(xp: number) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].xp) i++;
  const next = LEVELS[i + 1] ?? null;
  const cur = LEVELS[i];
  return {
    index: i,
    name: cur.name,
    floor: cur.xp,
    next: next ? { name: next.name, xp: next.xp, remaining: next.xp - xp } : null,
    progress: next ? Math.min(1, (xp - cur.xp) / (next.xp - cur.xp)) : 1,
  };
}
