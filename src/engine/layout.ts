/**
 * Arrangement (SPEC 6.3), Phase 1: a single row against the back wall
 * (GEN-04), in the order the services are listed, moved only as far as needed
 * to keep "not adjacent" pairs apart (decision D21). Gaps come from the
 * clearance rules at recommended values, or at practical values for the
 * "squeezed" size.
 *
 * Check mode: services with a position stay where they are; new ones go in
 * the first place along the back wall where they fit at recommended gaps,
 * else at practical gaps, keeping "not adjacent" pairs apart where possible.
 */
import type { AnnexChoice, ClearanceOptions } from './clearances.ts';
import { annexChoices, neededGap, pairRequirements, wallRequirements } from './clearances.ts';
import { mustNotTouch } from './combinations.ts';
import type { EngineContext } from './context.ts';
import { facingPairs, overlapX, overlapY, place } from './geometry.ts';
import { EXHAUSTIVE_ORDER_LIMIT, half } from './num.ts';
import type { Envelope, PlacedService } from './types.ts';

type Level = 'rec' | 'prac';

/**
 * Order for the row: list order, changed as little as possible so "not
 * adjacent" pairs aren't next to each other on any level (a service that stops
 * part way up no longer separates the two above it).
 */
export function orderRow(envs: Envelope[], ctx: EngineContext, levelsOf?: Map<string, string[]>): string[] {
  const n = envs.length;
  const items = envs.map((e) => ({ id: e.serviceId, envelope: e }));
  const clash = items.map((p) => items.map((q) => p !== q && mustNotTouch(ctx, p, q)));
  // Each distinct set of services present on a level, as a mask over items.
  const allLevels = [...new Set(envs.flatMap((e) => levelsOf?.get(e.serviceId) ?? []))];
  const masks = allLevels.length
    ? [...new Set(allLevels.map((lv) => items.map((it) => (levelsOf?.get(it.id)?.includes(lv) ? '1' : '0')).join('')))].map((m) => [...m].map((c) => c === '1'))
    : [items.map(() => true)];
  const conflicts = (o: number[]) => {
    let k = 0;
    for (const mask of masks) {
      const seq = o.filter((i) => mask[i]);
      for (let i = 1; i < seq.length; i++) if (clash[seq[i - 1]!]![seq[i]!]) k++;
    }
    return k;
  };
  const displacement = (o: number[]) => o.reduce((k, v, i) => k + Math.abs(v - i), 0);
  const start = items.map((_, i) => i);
  if (!conflicts(start)) return envs.map((e) => e.serviceId);

  let best = start;
  if (n <= EXHAUSTIVE_ORDER_LIMIT) {
    const weight = n * n + 1;
    let bestScore = conflicts(start) * weight;
    const used = new Array<boolean>(n).fill(false);
    const cur: number[] = [];
    const walk = () => {
      if (cur.length === n) {
        const score = conflicts(cur) * weight + displacement(cur);
        if (score < bestScore) {
          bestScore = score;
          best = [...cur];
        }
        return;
      }
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        used[i] = true;
        cur.push(i);
        walk();
        cur.pop();
        used[i] = false;
      }
    };
    walk();
  } else {
    best = [...start];
    for (let guard = 0; guard < n * n && conflicts(best); guard++) {
      let moved = false;
      for (let i = 0; i < n && !moved; i++) for (let j = 0; j < n && !moved; j++) {
        if (i === j) continue;
        const trial = [...best];
        const [x] = trial.splice(j, 1);
        trial.splice(i, 0, x!);
        if (conflicts(trial) < conflicts(best)) {
          best = trial;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  return best.map((i) => envs[i]!.serviceId);
}

/** Annex B: for each duct, the access choice that needs the least row length. */
export function chooseAnnexForRow(envs: Envelope[], ctx: EngineContext, base?: ClearanceOptions): Map<string, AnnexChoice> {
  const out = new Map<string, AnnexChoice>();
  for (const e of envs) {
    if (e.form !== 'duct') continue;
    let best: { c: AnnexChoice; len: number } | undefined;
    for (const c of annexChoices(e, ctx)) {
      const opts: ClearanceOptions = { ...base, ductCheck: 'annex-b', annex: new Map([[e.serviceId, c]]) };
      const len = neededGap(wallRequirements(e, 'left', ctx, opts), 'rec') + neededGap(wallRequirements(e, 'right', ctx, opts), 'rec');
      if (!best || len < best.len) best = { c, len };
    }
    if (best) out.set(e.serviceId, best.c);
  }
  return out;
}

export interface RowLayout {
  placed: PlacedService[];
  /** Length of wall the services need, gaps included. */
  rowLength: number;
  depth: number;
  /** Plain-English build-up of the row and depth. */
  why: string[];
}

function fmt(n: number): string {
  return String(Math.round(n));
}

export function rowLayout(envs: Envelope[], order: string[], levelsOf: Map<string, string[]>, ctx: EngineContext, opts: ClearanceOptions, level: Level): RowLayout {
  const byId = new Map(envs.map((e) => [e.serviceId, e]));
  const row = order.map((id) => byId.get(id)!);
  const placed: PlacedService[] = [];
  const why: string[] = [];
  if (!row.length) return { placed, rowLength: 0, depth: 0, why: ['No services yet.'] };
  const ruleList = (reqs: ReturnType<typeof wallRequirements>) => {
    const g = neededGap(reqs, level);
    const gov = reqs.filter((r) => (level === 'rec' ? (r.rec ?? r.prac) : r.fixed ? (r.rec ?? r.prac) : (r.prac ?? r.rec)) === g).map((r) => r.ruleId);
    return gov.length ? ` (${[...new Set(gov)].join(', ')})` : '';
  };

  let x = 0;
  let depth = 0;
  const parts: string[] = [];
  row.forEach((e, i) => {
    if (i === 0) {
      const reqs = wallRequirements(e, 'left', ctx, opts);
      const g = neededGap(reqs, level);
      x += g;
      parts.push(`wall gap ${fmt(g)}${ruleList(reqs)}`);
    }
    const back = wallRequirements(e, 'back', ctx, opts);
    const frontReqs = wallRequirements(e, 'front', ctx, opts);
    const gb = neededGap(back, level);
    const gf = neededGap(frontReqs, level);
    placed.push(place(e, x + half(e.outer.w), gb + half(e.outer.d), levelsOf.get(e.serviceId) ?? []));
    x += e.outer.w;
    parts.push(`${e.serviceId} ${fmt(e.outer.w)}`);
    const need = gb + e.outer.d + gf;
    if (need > depth) {
      depth = need;
      why[1] = `Depth ${fmt(need)} = back gap ${fmt(gb)}${ruleList(back)} + ${e.serviceId} ${fmt(e.outer.d)} + gap to door line ${fmt(gf)}${ruleList(frontReqs)}.`;
    }
    const next = row[i + 1];
    if (next) {
      const reqs = pairRequirements(e, 'right', next, ctx, opts);
      const g = neededGap(reqs, level);
      x += g;
      parts.push(`gap ${fmt(g)}${ruleList(reqs)}`);
    } else {
      const reqs = wallRequirements(e, 'right', ctx, opts);
      const g = neededGap(reqs, level);
      x += g;
      parts.push(`wall gap ${fmt(g)}${ruleList(reqs)}`);
    }
  });
  why[0] = `Row length ${fmt(x)} = ${parts.join(' + ')}.`;
  return { placed, rowLength: x, depth, why };
}

/** Check mode: keep positioned services; put the rest in the first place along the back wall where they fit. */
export function checkLayout(
  envs: Envelope[],
  positions: Map<string, { x: number; y: number }>,
  levelsOf: Map<string, string[]>,
  width: number,
  ctx: EngineContext,
  opts: ClearanceOptions,
): { placed: PlacedService[]; unplaced: string[] } {
  const placed: PlacedService[] = [];
  const unplaced: string[] = [];
  for (const e of envs) {
    const p = positions.get(e.serviceId);
    if (p) placed.push(place(e, p.x, p.y, levelsOf.get(e.serviceId) ?? []));
  }
  for (const e of envs) {
    if (positions.has(e.serviceId)) continue;
    const lv = levelsOf.get(e.serviceId) ?? [];
    const y = neededGap(wallRequirements(e, 'back', ctx, opts), 'rec') + half(e.outer.d);
    let done = false;
    const attempts: [Level, boolean][] = [
      ['rec', true],
      ['prac', true],
      ['prac', false],
    ];
    for (const [level, avoid] of attempts) {
      const left = neededGap(wallRequirements(e, 'left', ctx, opts), level);
      const candidates = [left, ...placed.map((q) => q.outer.x + q.outer.w + neededGap(pairRequirements(q.envelope, 'right', e, ctx, opts), level))].sort((a, b) => a - b);
      for (const x0 of candidates) {
        const trial = place(e, x0 + half(e.outer.w), y, lv);
        const rightGap = width - (trial.outer.x + trial.outer.w);
        if (rightGap < neededGap(wallRequirements(e, 'right', ctx, opts), level)) continue;
        const ok = placed.every((q) => {
          const ox = overlapX(q.outer, trial.outer);
          const oy = overlapY(q.outer, trial.outer);
          if (ox && oy) return false;
          if (oy) {
            const [a, b] = q.outer.x <= trial.outer.x ? [q, trial] : [trial, q];
            return b.outer.x - (a.outer.x + a.outer.w) >= neededGap(pairRequirements(a.envelope, 'right', b.envelope, ctx, opts), level);
          }
          if (ox) {
            const [a, b] = q.outer.y <= trial.outer.y ? [q, trial] : [trial, q];
            return b.outer.y - (a.outer.y + a.outer.d) >= neededGap(pairRequirements(a.envelope, 'front', b.envelope, ctx, opts), level);
          }
          return true;
        });
        const touchesBadNeighbour = avoid && facingPairs([...placed, trial]).some((f) => !f.clash && (f.a === trial || f.b === trial) && mustNotTouch(ctx, f.a, f.b));
        if (ok && !touchesBadNeighbour) {
          placed.push(trial);
          done = true;
          break;
        }
      }
      if (done) break;
    }
    if (!done) {
      // Doesn't fit: put it after the last service so the clash shows on the plan.
      const end = Math.max(0, ...placed.map((q) => q.outer.x + q.outer.w));
      placed.push(place(e, end + half(e.outer.w), y, lv));
      unplaced.push(e.serviceId);
    }
  }
  return { placed, unplaced };
}
