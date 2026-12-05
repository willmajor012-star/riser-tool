/**
 * Plan geometry: placing envelopes, and finding which services face each other
 * or a wall with nothing in between. x runs along the back wall from the left,
 * y from the back wall towards the door.
 */
import type { Face } from './clearances.ts';
import { half } from './num.ts';
import type { Envelope, PlacedService, Rect } from './types.ts';

export function centred(cx: number, cy: number, w: number, d: number): Rect {
  return { x: cx - half(w), y: cy - half(d), w, d };
}

export function place(e: Envelope, cx: number, cy: number, levels: string[]): PlacedService {
  return {
    id: e.serviceId,
    envelope: e,
    cx,
    cy,
    outer: centred(cx, cy, e.outer.w, e.outer.d),
    body: centred(cx, cy, e.body.w, e.body.d),
    insulated: e.insulated ? centred(cx, cy, e.insulated.w, e.insulated.d) : undefined,
    levels,
  };
}

const right = (r: Rect) => r.x + r.w;
const front = (r: Rect) => r.y + r.d;
const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;
export const overlapX = (a: Rect, b: Rect) => overlap(a.x, right(a), b.x, right(b));
export const overlapY = (a: Rect, b: Rect) => overlap(a.y, front(a), b.y, front(b));

export interface Facing {
  a: PlacedService;
  /** Face of A that looks at B. */
  faceA: Face;
  b: PlacedService;
  /** Clear gap between the envelopes; negative = they clash. */
  gap: number;
  clash: boolean;
}

/** Pairs of services that face each other with nothing between them (and clashes). */
export function facingPairs(items: PlacedService[]): Facing[] {
  const out: Facing[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const p = items[i]!;
      const q = items[j]!;
      const P = p.outer;
      const Q = q.outer;
      const ox = overlapX(P, Q);
      const oy = overlapY(P, Q);
      if (ox && oy) {
        const [a, b] = P.x <= Q.x ? [p, q] : [q, p];
        out.push({ a, faceA: 'right', b, gap: -Math.min(right(a.outer) - b.outer.x, front(P) - Q.y, front(Q) - P.y), clash: true });
        continue;
      }
      if (oy) {
        const [a, b] = P.x <= Q.x ? [p, q] : [q, p];
        const y0 = Math.max(a.outer.y, b.outer.y);
        const y1 = Math.min(front(a.outer), front(b.outer));
        const blocked = items.some((c) => c !== a && c !== b && overlap(c.outer.y, front(c.outer), y0, y1) && overlap(c.outer.x, right(c.outer), right(a.outer), b.outer.x));
        if (!blocked) out.push({ a, faceA: 'right', b, gap: b.outer.x - right(a.outer), clash: false });
      } else if (ox) {
        const [a, b] = P.y <= Q.y ? [p, q] : [q, p];
        const x0 = Math.max(a.outer.x, b.outer.x);
        const x1 = Math.min(right(a.outer), right(b.outer));
        const blocked = items.some((c) => c !== a && c !== b && overlap(c.outer.x, right(c.outer), x0, x1) && overlap(c.outer.y, front(c.outer), front(a.outer), b.outer.y));
        if (!blocked) out.push({ a, faceA: 'front', b, gap: b.outer.y - front(a.outer), clash: false });
      }
    }
  }
  return out;
}

export interface WallFacing {
  s: PlacedService;
  face: Face;
  gap: number;
}

/** Each service face that sees a riser wall (or the door line) with nothing in between. */
export function wallFacings(items: PlacedService[], width: number, depth: number): WallFacing[] {
  const out: WallFacing[] = [];
  for (const s of items) {
    const r = s.outer;
    const others = items.filter((c) => c !== s);
    if (!others.some((c) => overlapY(c.outer, r) && right(c.outer) <= r.x)) out.push({ s, face: 'left', gap: r.x });
    if (!others.some((c) => overlapY(c.outer, r) && c.outer.x >= right(r))) out.push({ s, face: 'right', gap: width - right(r) });
    if (!others.some((c) => overlapX(c.outer, r) && front(c.outer) <= r.y)) out.push({ s, face: 'back', gap: r.y });
    if (!others.some((c) => overlapX(c.outer, r) && c.outer.y >= front(r))) out.push({ s, face: 'front', gap: depth - front(r) });
  }
  return out;
}

/** Services with another service in front of them (double banked, GEN-04). */
export function rearServices(items: PlacedService[]): { rear: PlacedService; front: PlacedService; gap: number }[] {
  return facingPairs(items)
    .filter((f) => !f.clash && f.faceA === 'front')
    .map((f) => ({ rear: f.a, front: f.b, gap: f.gap }));
}

/** Distance from the door line back to a service's front face (ACC-10). */
export function depthBehindDoor(s: PlacedService, depth: number): number {
  return depth - front(s.outer);
}

export function inside(s: PlacedService, width: number, depth: number): boolean {
  const r = s.outer;
  return r.x >= 0 && r.y >= 0 && right(r) <= width && front(r) <= depth;
}
