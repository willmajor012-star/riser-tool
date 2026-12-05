/**
 * Plan geometry: placing envelopes, and finding which services face each other
 * or a wall with nothing in between. x runs along the back wall from the left,
 * y from the back wall towards the door.
 *
 * Orientation (Phase 4): a service sits against the back wall (the default) or
 * a side wall. Its envelope is in its own axes - w along its wall, d away from
 * it - and its own faces: back (to its wall), front (its access side, facing
 * across the riser), left and right as seen from the front. Plan faces are
 * turned into the service's own faces before any clearance rule is applied.
 */
import type { ServiceWall } from '../project/schema.ts';
import type { Face } from './clearances.ts';
import { half, mm } from './num.ts';
import type { Envelope, EnvelopePart, PlacedService, Rect, Size } from './types.ts';

export function centred(cx: number, cy: number, w: number, d: number): Rect {
  return { x: cx - half(w), y: cy - half(d), w, d };
}

/** Plan face -> the service's own face, by the wall it is against. */
const TO_LOCAL: Record<ServiceWall, Record<Face, Face>> = {
  back: { back: 'back', front: 'front', left: 'left', right: 'right' },
  // Facing the left wall from the walkway: the door is on your left.
  left: { left: 'back', right: 'front', front: 'left', back: 'right' },
  right: { right: 'back', left: 'front', back: 'left', front: 'right' },
};

export const OPPOSITE: Record<Face, Face> = { left: 'right', right: 'left', back: 'front', front: 'back' };

/** The service's own face that looks out of the given plan face. */
export function localFace(p: { wall: ServiceWall }, planFace: Face): Face {
  return TO_LOCAL[p.wall][planFace];
}

/** The plan face that is the service's own `face`. */
export function planFace(wall: ServiceWall, face: Face): Face {
  const m = TO_LOCAL[wall];
  return (Object.keys(m) as Face[]).find((k) => m[k] === face)!;
}

/** A size in the service's own axes (w along its wall, d away from it) as plan width x depth. */
export function planSize(wall: ServiceWall, s: Size): Size {
  return wall === 'back' ? s : { w: s.d, d: s.w };
}

/** Plan offset of a VRF pipe from the tray centre. */
export function partOffset(wall: ServiceWall, part: EnvelopePart): { dx: number; dy: number } {
  if (wall === 'left') return { dx: part.dy, dy: -part.dx };
  if (wall === 'right') return { dx: -part.dy, dy: part.dx };
  return { dx: part.dx, dy: part.dy };
}

export function place(e: Envelope, cx: number, cy: number, levels: string[], wall: ServiceWall = 'back'): PlacedService {
  const r = (s: Size) => {
    const p = planSize(wall, s);
    return centred(cx, cy, p.w, p.d);
  };
  return {
    id: e.serviceId,
    envelope: e,
    wall,
    cx,
    cy,
    outer: r(e.outer),
    body: r(e.body),
    insulated: e.insulated ? r(e.insulated) : undefined,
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
  /** Plan face of A that looks at B (B's is the opposite). */
  faceA: Face;
  b: PlacedService;
  /** Clear gap between the envelopes; negative = they clash. */
  gap: number;
  clash: boolean;
  /** A's and B's own faces that look at each other. */
  localA: Face;
  localB: Face;
}

function facing(a: PlacedService, faceA: Face, b: PlacedService, gap: number, clash: boolean): Facing {
  return { a, faceA, b, gap, clash, localA: localFace(a, faceA), localB: localFace(b, OPPOSITE[faceA]) };
}

/** Front faces looking at each other across the riser (a walkway in a walk-in riser): not adjacent, not double banked. */
export const acrossWalkway = (f: Facing) => f.localA === 'front' && f.localB === 'front';

/** Double banking: one service's front (its access side) is behind another service. */
export function rearOf(f: Facing, standIn?: number): { rear: PlacedService; front: PlacedService } | null {
  if (f.clash || acrossWalkway(f)) return null;
  // A gap you can stand in (walk-in passageway, D67) is working space, not a service in front.
  if (standIn !== undefined && mm(f.gap) >= mm(standIn)) return null;
  if (f.localA === 'front') return { rear: f.a, front: f.b };
  if (f.localB === 'front') return { rear: f.b, front: f.a };
  return null;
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
        out.push(facing(a, 'right', b, -Math.min(right(a.outer) - b.outer.x, front(P) - Q.y, front(Q) - P.y), true));
        continue;
      }
      if (oy) {
        const [a, b] = P.x <= Q.x ? [p, q] : [q, p];
        const y0 = Math.max(a.outer.y, b.outer.y);
        const y1 = Math.min(front(a.outer), front(b.outer));
        const blocked = items.some((c) => c !== a && c !== b && overlap(c.outer.y, front(c.outer), y0, y1) && overlap(c.outer.x, right(c.outer), right(a.outer), b.outer.x));
        if (!blocked) out.push(facing(a, 'right', b, b.outer.x - right(a.outer), false));
      } else if (ox) {
        const [a, b] = P.y <= Q.y ? [p, q] : [q, p];
        const x0 = Math.max(a.outer.x, b.outer.x);
        const x1 = Math.min(right(a.outer), right(b.outer));
        const blocked = items.some((c) => c !== a && c !== b && overlap(c.outer.x, right(c.outer), x0, x1) && overlap(c.outer.y, front(c.outer), front(a.outer), b.outer.y));
        if (!blocked) out.push(facing(a, 'front', b, b.outer.y - front(a.outer), false));
      }
    }
  }
  return out;
}

export interface WallFacing {
  s: PlacedService;
  /** Plan face (left / right = side walls, back = back wall, front = door line). */
  face: Face;
  /** The service's own face. */
  local: Face;
  gap: number;
}

/** Each service face that sees a riser wall (or the door line) with nothing in between. */
export function wallFacings(items: PlacedService[], width: number, depth: number): WallFacing[] {
  const out: WallFacing[] = [];
  for (const s of items) {
    const r = s.outer;
    const others = items.filter((c) => c !== s);
    const add = (face: Face, gap: number) => out.push({ s, face, local: localFace(s, face), gap });
    if (!others.some((c) => overlapY(c.outer, r) && right(c.outer) <= r.x)) add('left', r.x);
    if (!others.some((c) => overlapY(c.outer, r) && c.outer.x >= right(r))) add('right', width - right(r));
    if (!others.some((c) => overlapX(c.outer, r) && front(c.outer) <= r.y)) add('back', r.y);
    if (!others.some((c) => overlapX(c.outer, r) && c.outer.y >= front(r))) add('front', depth - front(r));
  }
  return out;
}

/** Services with another service in front of them (double banked, GEN-04). */
export function rearServices(items: PlacedService[]): { rear: PlacedService; front: PlacedService; gap: number }[] {
  return facingPairs(items).flatMap((f) => {
    const r = rearOf(f);
    return r ? [{ ...r, gap: f.gap }] : [];
  });
}

/** Distance from the door line back to a service's front face (ACC-10); for a side-wall service, to its far end. */
export function depthBehindDoor(s: PlacedService, depth: number): number {
  return s.wall === 'back' ? depth - front(s.outer) : depth - s.outer.y;
}

export function inside(s: PlacedService, width: number, depth: number): boolean {
  const r = s.outer;
  return r.x >= 0 && r.y >= 0 && right(r) <= width && front(r) <= depth;
}

/**
 * Walk-in working space: from the front of the back-wall services to the door
 * line, between the side-wall services. Worked out in bands up the riser, so a
 * walkway that is narrower in one place shows it there (`bands`); `narrowest`
 * is its clear width at the pinch.
 */
export function walkInSpace(items: PlacedService[], width: number, depth: number): (Rect & { bands: Rect[]; narrowest: number }) | null {
  const y0 = Math.max(0, ...items.filter((p) => p.wall === 'back').map((p) => front(p.outer)));
  if (!(depth > y0)) return null;
  const side = items.filter((p) => p.wall !== 'back');
  const ys = [...new Set([y0, depth, ...side.flatMap((p) => [p.outer.y, front(p.outer)]).filter((y) => y > y0 && y < depth)])].sort((a, b) => a - b);
  const bands: Rect[] = [];
  for (let i = 1; i < ys.length; i++) {
    const a = ys[i - 1]!;
    const b = ys[i]!;
    const here = side.filter((p) => overlap(p.outer.y, front(p.outer), a, b));
    const x0 = Math.max(0, ...here.filter((p) => p.wall === 'left').map((p) => right(p.outer)));
    const x1 = Math.min(width, ...here.filter((p) => p.wall === 'right').map((p) => p.outer.x));
    const last = bands[bands.length - 1];
    if (last && last.x === x0 && last.x + last.w === x1 && last.y + last.d === a) last.d += b - a;
    else bands.push({ x: x0, y: a, w: Math.max(0, x1 - x0), d: b - a });
  }
  if (!bands.length) return null;
  const x0 = Math.min(...bands.map((r) => r.x));
  const x1 = Math.max(...bands.map((r) => r.x + r.w));
  return { x: x0, y: y0, w: x1 - x0, d: depth - y0, bands, narrowest: Math.min(...bands.map((r) => r.w)) };
}
