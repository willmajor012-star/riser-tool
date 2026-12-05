/**
 * Tiers (SPEC 2): recommended met = green; between recommended and practical =
 * amber (squeezed, unless Fixed = Yes); beyond practical = red. A rule with
 * confidence C or a blank value shows as "needs a value".
 */
import { mm } from './num.ts';
import type { Requirement, Tier, ValueSource } from './types.ts';
import { TIER_ORDER } from './types.ts';

export function worst(tiers: Tier[]): Tier {
  let w: Tier = 'info';
  for (const t of tiers) if (TIER_ORDER.indexOf(t) < TIER_ORDER.indexOf(w)) w = t;
  return w;
}

function limits(r: Requirement): { rec: number; prac: number } | null {
  const rec = r.rec ?? r.prac;
  if (rec === null) return null;
  const prac = r.fixed ? rec : (r.prac ?? rec);
  return { rec, prac };
}

export function tierOf(achieved: number, r: Requirement): Tier {
  const l = limits(r);
  if (!l) return 'needs-value';
  const q = r.exact ? (x: number) => x : mm;
  const a = q(achieved);
  const ok = (limit: number) => (r.tighter === 'smaller' ? a >= q(limit) : a <= q(limit));
  const t: Tier = ok(l.rec) ? 'green' : ok(l.prac) ? 'amber' : 'red';
  return r.needsValue && t !== 'red' ? 'needs-value' : t;
}

function fmt(n: number | null): string {
  return n === null ? 'needs a value' : String(mm(n));
}

export interface Evaluation {
  tier: Tier;
  recommended?: number;
  practical?: number;
  ruleIds: string[];
  sources: ValueSource[];
  note?: string;
  why: string[];
}

/** Evaluate an achieved value against every requirement that applies; the worst tier wins. */
export function evaluate(achieved: number | undefined, reqs: Requirement[]): Evaluation {
  const ruleIds = [...new Set(reqs.flatMap((r) => [r.ruleId, ...r.sources.map((s) => ('ruleId' in s ? s.ruleId : '')).filter(Boolean)]))];
  const sources = reqs.flatMap((r) => r.sources);
  if (!reqs.length) return { tier: 'info', ruleIds, sources, why: ['No active rule applies here (rules turned off or not applicable), so it is not checked.'] };
  const tiers = reqs.map((r) => (achieved === undefined ? (limits(r) ? 'info' : 'needs-value') : tierOf(achieved, r)));
  const tier = worst(tiers);
  const larger = reqs.every((r) => r.tighter === 'larger');
  const pick = (vals: number[]) => (vals.length ? (larger ? Math.min(...vals) : Math.max(...vals)) : undefined);
  const lims = reqs.map(limits).filter((l) => l !== null);
  const why = reqs.map((r, i) => {
    const l = limits(r);
    const vals = l ? (l.rec === l.prac ? `${fmt(l.rec)}${r.fixed ? ' (fixed, no squeeze)' : ''}` : `recommended ${fmt(l.rec)}, practical ${fmt(l.prac)}`) : 'needs a value';
    return `${r.text}: ${vals}${achieved === undefined || !l ? '' : ` - ${tiers[i]}`}.`;
  });
  const squeezed = reqs.filter((_, i) => tiers[i] === 'amber' || tiers[i] === 'red').map((r) => r.note).filter((n) => n.trim());
  return {
    tier,
    recommended: pick(lims.map((l) => l.rec)),
    practical: pick(lims.map((l) => l.prac)),
    ruleIds,
    sources,
    note: squeezed.length ? [...new Set(squeezed)].join(' ') : undefined,
    why,
  };
}
