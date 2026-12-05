/**
 * After a rule change: which checks moved between green, amber and red
 * (SPEC 5.2), and which checks a rule affects in the open project ("where
 * used"). Pure functions over engine results.
 */
import type { CheckResult, RiserResult, Tier } from './types.ts';

export interface TierEntry {
  riserId: string;
  key: string;
  title: string;
  tier: Tier;
}

export type TierSnapshot = Map<string, TierEntry>;

export function snapshot(risers: RiserResult[]): TierSnapshot {
  const out: TierSnapshot = new Map();
  for (const r of risers) for (const c of r.results) out.set(`${r.riserId}|${c.key}`, { riserId: r.riserId, key: c.key, title: c.title, tier: c.tier });
  return out;
}

const WORST_FIRST: Tier[] = ['red', 'needs-value', 'amber', 'green', 'info'];

export interface Move {
  riserId: string;
  key: string;
  title: string;
  /** null: the check is new. */
  from: Tier | null;
  /** null: the check no longer applies. */
  to: Tier | null;
}

/** Checks whose tier changed, worst result first. Information-only results are left out. */
export function compareSnapshots(before: TierSnapshot, after: TierSnapshot): Move[] {
  const moves: Move[] = [];
  for (const [k, a] of after) {
    const b = before.get(k);
    if (b?.tier === a.tier) continue;
    if (a.tier === 'info' && (!b || b.tier === 'info')) continue;
    moves.push({ riserId: a.riserId, key: a.key, title: a.title, from: b?.tier ?? null, to: a.tier });
  }
  for (const [k, b] of before) {
    if (after.has(k) || b.tier === 'info') continue;
    moves.push({ riserId: b.riserId, key: b.key, title: b.title, from: b.tier, to: null });
  }
  const rank = (t: Tier | null) => WORST_FIRST.indexOf(t ?? 'info');
  return moves.sort((x, y) => rank(x.to) - rank(y.to) || x.riserId.localeCompare(y.riserId) || x.key.localeCompare(y.key));
}

export interface Use {
  riserId: string;
  check: CheckResult;
}

/** Every check in the project that cites the rule, or reads one of its values. */
export function whereUsed(risers: RiserResult[], ruleId: string): Use[] {
  const out: Use[] = [];
  for (const r of risers) {
    for (const c of r.results) {
      if (c.ruleIds.includes(ruleId) || c.sources.some((s) => s.kind !== 'input' && s.ruleId === ruleId)) out.push({ riserId: r.riserId, check: c });
    }
  }
  return out;
}
