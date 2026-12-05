/**
 * Gap dimensions on the plan, from the check results, measured in the layout
 * shown (shared by the screen plan and the drawing exports so they match).
 */
import type { CheckResult, PlacedService, Tier } from '../../engine/types.ts';

export interface Dim {
  /** Between services on opposite side walls (across the walkway). */
  across?: boolean;
  /** Engine plan coordinates (y from the back wall). */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tier: Tier;
  value: number;
  key: string;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 0;

/** Every gap dimension the results give. */
function gapDims(results: CheckResult[], shown: Map<string, PlacedService>, W: number, D: number, squeezed: boolean): Dim[] {
  const dims: Dim[] = [];
  const tierFor = (r: CheckResult, gap: number): Tier => {
    if (!squeezed) return r.tier;
    if (r.tier === 'needs-value' || r.recommended === undefined) return r.tier;
    const g = Math.round(gap);
    return g >= Math.round(r.recommended) ? 'green' : r.practical !== undefined && g >= Math.round(r.practical) ? 'amber' : 'red';
  };
  for (const r of results) {
    if (r.check === 'service gap' && r.services.length === 2) {
      const a = shown.get(r.services[0]!);
      const b = shown.get(r.services[1]!);
      if (!a || !b) continue;
      const A = a.outer;
      const B = b.outer;
      if (overlap(A.y, A.y + A.d, B.y, B.y + B.d)) {
        const [l, rr] = A.x <= B.x ? [A, B] : [B, A];
        const y = (Math.max(l.y, rr.y) + Math.min(l.y + l.d, rr.y + rr.d)) / 2;
        const gap = rr.x - (l.x + l.w);
        dims.push({ x1: l.x + l.w, y1: y, x2: rr.x, y2: y, tier: tierFor(r, gap), value: gap, key: r.key, across: a.wall !== 'back' && b.wall !== 'back' && a.wall !== b.wall });
      } else if (overlap(A.x, A.x + A.w, B.x, B.x + B.w)) {
        const [t, bb] = A.y <= B.y ? [A, B] : [B, A];
        const x = (Math.max(t.x, bb.x) + Math.min(t.x + t.w, bb.x + bb.w)) / 2;
        const gap = bb.y - (t.y + t.d);
        dims.push({ x1: x, y1: t.y + t.d, x2: x, y2: bb.y, tier: tierFor(r, gap), value: gap, key: r.key });
      }
    } else if (r.check === 'wall gap' && r.services.length === 1) {
      const p = shown.get(r.services[0]!);
      const face = r.key.split(':').pop();
      if (!p) continue;
      const o = p.outer;
      const cx = o.x + o.w / 2;
      const cy = o.y + o.d / 2;
      if (face === 'left') dims.push({ x1: 0, y1: cy, x2: o.x, y2: cy, tier: tierFor(r, o.x), value: o.x, key: r.key });
      if (face === 'right') dims.push({ x1: o.x + o.w, y1: cy, x2: W, y2: cy, tier: tierFor(r, W - o.x - o.w), value: W - o.x - o.w, key: r.key });
      if (face === 'back') dims.push({ x1: cx, y1: 0, x2: cx, y2: o.y, tier: tierFor(r, o.y), value: o.y, key: r.key });
      if (face === 'front') dims.push({ x1: cx, y1: o.y + o.d, x2: cx, y2: D, tier: tierFor(r, D - o.y - o.d), value: D - o.y - o.d, key: r.key });
    }
  }
  return dims;
}

/**
 * The gap dimensions worth drawing. Green ones are drawn only to the nearest
 * neighbour (a service with something between it and the wall still gets its
 * check, but no long dimension across the drawing); of the green gaps to the
 * door line and across a walkway, only the tightest.
 */
export function visibleGapDims(results: CheckResult[], shown: PlacedService[], W: number, D: number, squeezed: boolean): Dim[] {
  const byId = new Map(shown.map((p) => [p.id, p]));
  const between = (d: Dim) => {
    if (d.y1 !== d.y2) return false;
    const [a, b] = d.x1 < d.x2 ? [d.x1, d.x2] : [d.x2, d.x1];
    return shown.some((p) => p.outer.x >= a - 0.5 && p.outer.x + p.outer.w <= b + 0.5);
  };
  const dims = gapDims(results, byId, W, D, squeezed);
  const fronts = dims.filter((d) => d.tier === 'green' && d.key.endsWith(':front'));
  const tightest = fronts.reduce<Dim | null>((m, d) => (!m || d.value < m.value ? d : m), null);
  const across = dims.filter((d) => d.tier === 'green' && d.across);
  const narrowest = across.reduce<Dim | null>((m, d) => (!m || d.value < m.value ? d : m), null);
  return dims.filter((d) => {
    if (d.tier === 'green' && between(d)) return false;
    if (fronts.includes(d) && d !== tightest) return false;
    if (across.includes(d) && d !== narrowest) return false;
    return true;
  });
}
