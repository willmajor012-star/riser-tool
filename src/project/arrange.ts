/**
 * Typing a gap on the plan (D96). Given the layout on screen and a gap
 * dimension, work out where the services go so that the gap is the value
 * typed, then lock the layout as it is (so nothing else jumps about):
 * - a gap along a wall (between two services in a row, or the first one to
 *   the end wall) moves that service and everything beyond it along the row;
 * - a gap out from a wall (a service off the back wall, or one in front of
 *   another) moves that one service.
 * Gaps the tool sets itself (to the far wall or the door line in "Size it")
 * and the walkway across a walk-in riser are not typed here: the message says
 * what to change instead. Pure: no rule values, no screen.
 */
import type { PlacedService } from '../engine/types.ts';
import type { Riser, ServiceWall } from './schema.ts';
import { positionHolder } from '../engine/legs.ts';

export interface GapDim {
  key: string;
  /** End points (engine plan coordinates); horizontal when y1 = y2. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  value: number;
  across?: boolean;
}

export type GapEditResult = { ok: true; moved: string[]; note: string } | { ok: false; why: string };

type Axis = 'x' | 'y';
const alongOf = (w: ServiceWall): Axis => (w === 'back' ? 'x' : 'y');
const centre = (p: PlacedService, a: Axis) => (a === 'x' ? p.cx : p.cy);
const start = (p: PlacedService, a: Axis) => (a === 'x' ? p.outer.x : p.outer.y);
/** Distance of a service's centre from its own wall. */
const offWall = (p: PlacedService, W: number) => (p.wall === 'back' ? p.cy : p.wall === 'left' ? p.cx : W - p.cx);
const round = (v: number) => Math.round(v * 100) / 100; // not-a-rule: positions kept to 0.01 mm

/**
 * Move services so the gap `dim` becomes `value`, and lock every service at
 * its (new) place. `mode` is the riser's: in "Size it" the right-hand wall and
 * the door line follow the services, so gaps to them aren't typed.
 */
export function setGap(riser: Riser, placed: PlacedService[], dim: GapDim, value: number, W: number, mode: 'size' | 'check'): GapEditResult {
  if (!Number.isFinite(value) || value < 0) return { ok: false, why: 'A gap is a number of mm, 0 or more.' };
  if (dim.across) return { ok: false, why: 'That is the walkway across the riser: change the riser width (click the overall width) instead.' };
  const delta = value - dim.value;
  const axis: Axis = dim.y1 === dim.y2 ? 'x' : 'y';
  const [kind, a, b] = dim.key.split(':');
  const byId = new Map(placed.map((p) => [p.id, p]));
  const pos = new Map(placed.map((p) => [p.id, { x: p.cx, y: p.cy, wall: p.wall }]));
  const moved = new Set<string>();
  const shift = (p: PlacedService, d: number, ax: Axis) => {
    const q = pos.get(p.id)!;
    q[ax] += d;
    moved.add(p.id);
  };
  /** Everything on wall `w` from `from` onwards along it. */
  const along = (w: ServiceWall, from: number, d: number) => {
    const ax = alongOf(w);
    for (const p of placed) if (p.wall === w && start(p, ax) >= from - 0.5) shift(p, d, ax);
  };

  if (kind === 'gap') {
    const A = byId.get(a ?? '');
    const B = byId.get(b ?? '');
    if (!A || !B) return { ok: false, why: 'Those services are not on this plan.' };
    if (A.wall === B.wall && alongOf(A.wall) === axis) {
      // Two services in a row: the one further along, and everything past it, moves.
      const far = centre(A, axis) > centre(B, axis) ? A : B;
      along(far.wall, start(far, axis), delta);
    } else {
      // One in front of the other (or on different walls): the one further from its wall moves away.
      const [near, far] = offWall(A, W) <= offWall(B, W) ? [A, B] : [B, A];
      shift(far, Math.sign(centre(far, axis) - centre(near, axis) || 1) * delta, axis);
    }
  } else if (kind === 'wall') {
    const S = byId.get(a ?? '');
    const face = b as 'left' | 'right' | 'back' | 'front';
    if (!S) return { ok: false, why: 'That service is not on this plan.' };
    const farFace = face === 'right' || face === 'front';
    if (farFace && mode === 'size')
      return { ok: false, why: `In "Size it" the ${face === 'right' ? 'right-hand wall' : 'door line'} sits where the clearance rule puts it. Change that rule in "Clearances in this riser", or click the overall ${face === 'right' ? 'width' : 'depth'} to fix the riser size.` };
    const d = farFace ? -delta : delta;
    if (alongOf(S.wall) === axis) {
      // To the end walls of the row: the whole row on that wall slides.
      for (const p of placed) if (p.wall === S.wall) shift(p, d, axis);
    } else shift(S, d, axis);
  } else return { ok: false, why: 'Only gaps between services and to the walls can be typed.' };

  // Lock the whole layout where it now is, so the rest stays put.
  for (const p of placed) {
    const q = pos.get(p.id)!;
    const s = positionHolder(riser, p.id);
    if (s) s.position = { x: round(q.x), y: round(q.y), ...(q.wall !== 'back' ? { wall: q.wall } : {}) };
  }
  const list = [...moved];
  return { ok: true, moved: list, note: list.length ? `${list.length > 6 ? `${list.slice(0, 6).join(', ')} and ${list.length - 6} more` : list.join(', ')} moved ${Math.abs(Math.round(delta))} mm.` : 'Nothing needed to move.' };
}
