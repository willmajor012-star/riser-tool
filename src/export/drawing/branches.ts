/**
 * Branch take-offs in the section (D99), shared by the screen and the exports.
 * In model mm with z up (elevation above datum), as the export section draws.
 *
 * High level: the branch tees off the main under the slab and runs out to the
 * nearer wall, with its valves, meter or damper in the horizontal.
 * Low level: a tee beside the main at low level, the leg rising in the riser
 * with the valve and meter set in the vertical, then out at high level.
 */
import type { LevelGeom } from '../../engine/levels.ts';
import type { BranchDraw, PlacedService, Rect } from '../../engine/types.ts';
import { INK, pen, type Item, type LayerId, type Pt } from './model.ts';

export interface BranchView {
  /** Plan rectangle to [from, to] along the drawing. */
  span: (r: Rect) => [number, number];
  /** Width of the drawing (internal width or depth). */
  W: number;
  /** Text size, model mm. */
  fs: number;
  layer: LayerId;
  colour: string;
}

/** Drawing style (display only): symbol size and run length in text heights. */
const SYMBOL = 0.35;
const THIN = 0.2;
const RUN = 7;

export function fittingsText(d: BranchDraw): string {
  return [d.valves ? 'valves' : '', d.meter ? 'meter' : '', d.damper ? 'damper' : ''].filter(Boolean).join(' + ');
}

/** Whether a branch is drawn: it has a size, or fittings to show, or a leg. */
export const drawn = (d: BranchDraw) => d.outer > 0 || d.valves || d.meter || !!d.leg;

const thick = (d: BranchDraw, fs: number) => (d.outer > 0 ? d.outer : fs * THIN);
const symbol = (t: number, fs: number) => Math.max(t * 0.8, fs * SYMBOL);

/**
 * High-level branches on one level that leave the same way would draw on top of
 * each other (in plan they sit side by side). Each is drawn a little lower than
 * the one nearer the wall, with its fittings past the mains it crosses.
 */
export function highBranchOffsets(ds: BranchDraw[], lv: string, byId: Map<string, PlacedService>, span: (r: Rect) => [number, number], W: number, fs: number): Map<BranchDraw, { drop: number; from: number }> {
  const out = new Map<BranchDraw, { drop: number; from: number }>();
  const items = ds
    .filter((d) => d.route === 'high' && d.levels.includes(lv) && byId.has(d.main) && drawn(d))
    .map((d) => {
      const [m0, m1] = span(byId.get(d.main)!.outer);
      const dir = (m0 + m1) / 2 <= W / 2 ? -1 : 1;
      return { d, m0, m1, dir, wallGap: dir < 0 ? m0 : W - m1 };
    });
  for (const dir of [-1, 1]) {
    const group = items.filter((x) => x.dir === dir).sort((p, q) => p.wallGap - q.wallGap);
    let drop = 0;
    group.forEach((x, i) => {
      const crossed = group.slice(0, i);
      const from = dir < 0 ? Math.min(x.m0, ...crossed.map((c) => c.m0)) : Math.max(x.m1, ...crossed.map((c) => c.m1));
      out.set(x.d, { drop, from });
      const t = thick(x.d, fs);
      drop += Math.max(t, symbol(t, fs) * 1.6) + fs * THIN;
    });
  }
  return out;
}

export function branchItems(d: BranchDraw, l: LevelGeom, main: PlacedService | undefined, leg: PlacedService | undefined, v: BranchView, offset?: { drop: number; from: number }): { items: Item[]; box: { x: number; y: number; w: number; h: number } } | null {
  const { span, W, fs, layer, colour } = v;
  const t = thick(d, fs);
  const a = symbol(t, fs);
  const items: Item[] = [];
  const pipePen = pen(colour, 1.2);
  const pipeFill = { colour, opacity: 0.55 };
  const symPen = pen(INK, 0.8);
  const white = { colour: '#ffffff', opacity: 1 };
  const rect = (x0: number, x1: number, z0: number, z1: number, fill = pipeFill, stroke = pipePen) =>
    items.push({ layer, shape: { type: 'rect', x: Math.min(x0, x1), y: Math.min(z0, z1), w: Math.abs(x1 - x0), h: Math.abs(z1 - z0) }, stroke, fill });
  const poly = (pts: Pt[]) => items.push({ layer, shape: { type: 'poly', pts, closed: true }, stroke: symPen, fill: white });
  const valve = (x: number, z: number, vertical: boolean) =>
    poly(vertical ? [[x - a * 0.6, z - a], [x + a * 0.6, z + a], [x - a * 0.6, z + a], [x + a * 0.6, z - a]] : [[x - a, z + a * 0.6], [x + a, z - a * 0.6], [x + a, z + a * 0.6], [x - a, z - a * 0.6]]);
  const meter = (x: number, z: number) => {
    items.push({ layer, shape: { type: 'circle', cx: x, cy: z, r: a * 0.8 }, stroke: symPen, fill: white });
    items.push({ layer, shape: { type: 'text', x, y: z, text: 'M', height: a, anchor: 'middle', middle: true, bold: true }, fill: { colour: INK, opacity: 1 } });
  };
  const damper = (x: number, z: number) => {
    items.push({ layer, shape: { type: 'rect', x: x - a, y: z - t / 2, w: a * 2, h: t }, stroke: symPen, fill: white });
    items.push({ layer, shape: { type: 'poly', pts: [[x - a, z - t / 2], [x + a, z + t / 2]], closed: false }, stroke: symPen });
  };
  /** Label running up the drawing beside a pipe, from z. */
  const label = (x: number, z: number, txt: string) =>
    items.push({ layer, shape: { type: 'text', x, y: z, text: txt, height: fs * 0.4, anchor: 'start', angle: 90, halo: true }, fill: { colour: INK, opacity: 1 } });
  /** Fittings along a run from `from` in direction `dir` (horizontal), or up from `from` (vertical), spread over `length` if given. */
  const fittings = (from: number, dir: number, at: number, vertical: boolean, length?: number) => {
    const list: ('v' | 'm' | 'd')[] = d.damper ? ['d'] : d.valves && d.meter ? ['v', 'm', 'v'] : d.valves ? ['v', 'v'] : d.meter ? ['m'] : [];
    list.forEach((k, i) => {
      const p = length ? from + (dir * length * (i + 1)) / (list.length + 1) : from + dir * a * (1.5 + i * 2.2);
      const [x, z] = vertical ? [at, p] : [p, at];
      if (k === 'v') valve(x, z, vertical);
      else if (k === 'm') meter(x, z);
      else damper(x, z);
    });
  };
  const what = fittingsText(d);
  const name = `${d.size || 'size?'}${what ? ` + ${what}` : ''}`;

  if (d.route === 'high') {
    if (!main) return null;
    const [m0, m1] = span(main.body);
    const mid = (m0 + m1) / 2;
    const dir = mid <= W / 2 ? -1 : 1;
    const start = dir < 0 ? m0 : m1;
    const from = offset?.from ?? start;
    const end = dir < 0 ? Math.min(0, from - a * RUN) : Math.max(W, from + a * RUN);
    const z = l.ffl + d.exit - (offset?.drop ?? 0);
    // The tee: down the main from the exit height to the branch.
    rect(start, end, z - t / 2, z + t / 2);
    fittings(from, dir, z, false, d.setLength && Math.abs(end - from) > d.setLength ? d.setLength : undefined);
    label(m1 + fs * 0.5, z - t / 2 - fs * 0.3 - fs * 0.4 * name.length * 0.6, `${d.main} ${name}`);
    const x0 = Math.min(start, end);
    return { items, box: { x: x0, y: z - t / 2, w: Math.abs(end - start), h: t } };
  }

  if (!leg) return null;
  const [l0, l1] = span(leg.body);
  const lmid = (l0 + l1) / 2;
  const zTee = l.ffl + (d.tee ?? t);
  const zExit = l.ffl + d.exit;
  // The leg, from the tee up to where it leaves at high level.
  rect(l0, l1, zTee - t / 2, zExit + t / 2);
  // The tee from the main, at low level.
  if (main) {
    const [m0, m1] = span(main.body);
    const [from, to] = (m0 + m1) / 2 < lmid ? [m1, l0] : [m0, l1];
    rect(from, to, zTee - t / 2, zTee + t / 2);
  }
  // Out at high level, away from the main (plain pipe onto the floor).
  const away = main ? (lmid >= (span(main.body)[0] + span(main.body)[1]) / 2 ? 1 : -1) : lmid <= W / 2 ? -1 : 1;
  const out = away > 0 ? l1 : l0;
  rect(out, out + away * a * RUN * 0.6, zExit - t / 2, zExit + t / 2);
  // The valve and meter set in the vertical.
  if (d.set) {
    const [o0, o1] = span(leg.outer);
    items.push({ layer, shape: { type: 'rect', x: o0, y: l.ffl + d.set.bottom, w: o1 - o0, h: d.set.top - d.set.bottom }, stroke: pen(colour, 1, [3, 2]), fill: { colour: '#ffffff', opacity: 0.6 } });
    fittings(l.ffl + d.set.bottom, 1, lmid, true, d.set.top - d.set.bottom);
  } else if (d.valves || d.meter) fittings(zTee + t, 1, lmid, true);
  const above = d.set ? l.ffl + d.set.top : zTee + t + a * RUN;
  label(l1 + fs * 0.5, above + fs * 0.3, `${leg.id} ${name}`);
  const [o0, o1] = span(leg.outer);
  return { items, box: { x: Math.min(o0, l0), y: zTee - t / 2, w: Math.max(o1, l1) - Math.min(o0, l0), h: zExit - zTee + t } };
}
