/**
 * Section up the building (SPEC 8.4, 9): an elevation looking at the back wall
 * from the door, true to scale in mm. Levels, slabs with their openings,
 * ceiling voids, each service as a column at its plan position, and the
 * vertical zones from the engine (dampers, valve sets, branch kits, tap-offs,
 * end zones, access panels).
 */
import { equipmentBand, levelGeometry, type LevelGeom } from '../engine/levels.ts';
import type { PlacedService, Rect, RiserResult, SectionZone } from '../engine/types.ts';
import type { Project, Riser, ServiceWall } from '../project/schema.ts';
import { DESIGN_AID_NOTE } from './constants.ts';
import { mm, svg } from './dom.ts';
import { OPENING_COLOUR, TIER_COLOUR } from './plan.ts';
import { library } from './state.ts';
import { branchItems, drawn, fittingsText, highBranchOffsets } from '../export/drawing/branches.ts';
import type { Item } from '../export/drawing/model.ts';

/** One export drawing item (z up, model mm) as SVG on the screen section. */
function itemSvg(it: Item, Y: (z: number) => number): SVGElement {
  const sh = it.shape;
  const stroke = it.stroke ? { stroke: it.stroke.colour, 'stroke-width': 1, ...ns, ...(it.stroke.dash ? { 'stroke-dasharray': '3 2' } : {}) } : { stroke: 'none' };
  const fill = it.fill && sh.type !== 'text' ? { fill: it.fill.colour, 'fill-opacity': it.fill.opacity } : { fill: 'none' };
  switch (sh.type) {
    case 'rect':
      return svg('rect', { x: sh.x, y: Y(sh.y + sh.h), width: sh.w, height: sh.h, ...stroke, ...fill });
    case 'circle':
      return svg('circle', { cx: sh.cx, cy: Y(sh.cy), r: sh.r, ...stroke, ...fill });
    case 'poly':
      return svg('path', { d: sh.pts.map(([x, z], i) => `${i ? 'L' : 'M'} ${x} ${Y(z)}`).join(' ') + (sh.closed ? ' Z' : ''), ...stroke, ...fill });
    case 'text':
      return svg('text', { x: sh.x, y: Y(sh.y), transform: sh.angle ? `rotate(${-sh.angle} ${sh.x} ${Y(sh.y)})` : undefined, 'font-size': sh.height, 'text-anchor': sh.anchor, 'dominant-baseline': sh.middle ? 'central' : undefined, 'font-weight': sh.bold ? 600 : undefined, fill: it.fill?.colour ?? '#1d2430', ...(sh.halo ? { stroke: '#fff', 'stroke-width': sh.height * 0.15, 'paint-order': 'stroke' } : {}) }, sh.text);
    default:
      return svg('g', {});
  }
}

const ns = { 'vector-effect': 'non-scaling-stroke' };

const ZONE_FILL: Record<SectionZone['kind'], string> = {
  damper: '#fff3e0',
  valves: '#e3f2fd',
  'branch-kit': '#e8f5e9',
  'tap-off': '#f3e5f5',
  'end-zone': '#fafafa',
  'access-panel': '#fff',
};

/** Slab segments left after cutting out the openings (x ranges). */
function solidSegments(from: number, to: number, holes: [number, number][]): [number, number][] {
  const sorted = [...holes].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let x = from;
  for (const [a, b] of sorted) {
    if (a > x) out.push([x, Math.min(a, to)]);
    x = Math.max(x, b);
  }
  if (x < to) out.push([x, to]);
  return out;
}

/**
 * Looking at the back wall from the door, the drawing runs along x. Looking at
 * a side wall from the walkway (cut down the middle of the riser), it runs
 * along y: for the left wall the door is on the left of the drawing, for the
 * right wall the back wall is. Returns the [from, to] span of a plan rectangle.
 */
function spanOf(look: ServiceWall, depth: number): (r: Rect) => [number, number] {
  if (look === 'left') return (r) => [depth - (r.y + r.d), depth - r.y];
  if (look === 'right') return (r) => [r.y, r.y + r.d];
  return (r) => [r.x, r.x + r.w];
}

export function sectionSvg(project: Project, riser: Riser, res: RiserResult, fitHeight: boolean, look: ServiceWall = 'back'): SVGSVGElement {
  const geo = levelGeometry(project);
  const ids = riser.levels?.length ? riser.levels : project.levels.map((l) => l.id);
  const levels = ids.map((id) => geo.get(id)).filter((g): g is LevelGeom => !!g).sort((a, b) => a.ffl - b.ffl);
  const side = look !== 'back';
  const W = side ? res.depth : res.width;
  const span = spanOf(look, res.depth);
  const sx = (r: Rect) => span(r)[0];
  const sw = (r: Rect) => span(r)[1] - span(r)[0];
  const mid = (p: PlacedService) => (span(p.outer)[0] + span(p.outer)[1]) / 2;
  const E = Math.max(W, 1500); // not-a-rule: minimum drawing width, display only
  const fs = E / 30;
  const wall = fs * 1.2;
  const labelW = fs * 9;
  const margin = fs * 2;
  const topLabels = fs * 8;
  const stub = wall * 3;

  const first = levels[0];
  const last = levels[levels.length - 1];
  const zBottom = first ? first.ffl - first.slab : 0;
  const zTop = last ? last.ffl + last.floorToFloor : 0;
  const H = zTop - zBottom;
  const Y = (z: number) => zTop - z; // elevation to drawing y (down the page)
  const titleH = fs * 8;
  const x0 = -stub - labelW - margin;
  const y0 = -topLabels - margin;
  const vbW = W + 2 * stub + labelW + 2 * margin;
  const vbH = H + topLabels + 2 * margin + titleH;

  const root = svg('svg', {
    class: `section${fitHeight ? ' fit-height' : ''}`,
    viewBox: `${x0} ${y0} ${vbW} ${vbH}`,
    role: 'img',
    'aria-label': `Section of riser ${riser.id}`,
    'data-testid': 'section',
    xmlns: 'http://www.w3.org/2000/svg',
  });
  root.append(
    svg(
      'defs',
      {},
      svg('pattern', { id: 'sec-wall', patternUnits: 'userSpaceOnUse', width: fs * 0.5, height: fs * 0.5, patternTransform: 'rotate(45)' }, svg('line', { x1: 0, y1: 0, x2: 0, y2: fs * 0.5, stroke: '#5b6676', 'stroke-width': fs * 0.1 })),
      svg('pattern', { id: 'sec-end', patternUnits: 'userSpaceOnUse', width: fs * 0.6, height: fs * 0.6, patternTransform: 'rotate(-45)' }, svg('line', { x1: 0, y1: 0, x2: 0, y2: fs * 0.6, stroke: '#9aa5b1', 'stroke-width': fs * 0.06 })),
    ),
  );
  if (!first || !last) {
    root.append(svg('text', { x: 0, y: 0, 'font-size': fs }, 'Add levels on the Project screen to draw the section.'));
    return root;
  }

  // Riser walls (left and right), full height.
  root.append(
    svg('rect', { x: -wall, y: Y(zTop), width: wall, height: H, fill: 'url(#sec-wall)', stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    svg('rect', { x: W, y: Y(zTop), width: wall, height: H, fill: 'url(#sec-wall)', stroke: '#1d2430', 'stroke-width': 1, ...ns }),
  );

  // Services as columns from the floor of their first level to the soffit of their last.
  // Side views show the half of the riser beyond the cut; the farthest are drawn first.
  const cut = res.width / 2;
  const services = res.services
    .filter((p) => (look === 'left' ? p.cx <= cut : look === 'right' ? p.cx > cut : true))
    .sort((a, b) => (look === 'left' ? a.cx - b.cx : look === 'right' ? b.cx - a.cx : a.cy - b.cy));
  for (const p of services) {
    const on = levels.filter((l) => p.levels.includes(l.id));
    const lo = on[0];
    const hi = on[on.length - 1];
    if (!lo || !hi) continue;
    const bottom = lo.ffl;
    const top = hi.ffl + hi.clear;
    const type = library.types.find((t) => t.id === p.envelope.facts.service.type);
    const colour = type?.colour ?? '#555';
    // Branch legs (D99) are drawn with their branch, below.
    if (p.envelope.facts.service.leg) continue;
    const g = svg('g', { class: 'svc', 'data-svc': p.id });
    if (p.envelope.facts.atLevel) {
      // In-riser equipment: a box on each floor it is on (D76).
      for (const l of on) {
        const b = equipmentBand(p.envelope.facts.service, l);
        g.append(svg('rect', { x: sx(p.outer), y: Y(b.top), width: sw(p.outer), height: b.top - b.bottom, fill: colour, 'fill-opacity': 0.35, stroke: colour, 'stroke-width': 1.2, ...ns, class: 'outline' }));
        const lx = mid(p) + fs * 0.2;
        const ly = Y(b.bottom) - fs * 0.3;
        g.append(svg('text', { x: lx, y: ly, 'font-size': fs * 0.5, transform: `rotate(-90 ${lx} ${ly})`, fill: '#1d2430', 'font-weight': 600 }, p.id));
      }
      g.append(svg('title', {}, `${p.id}: ${type?.name ?? ''}, on ${on.map((l) => l.id).join(', ')}`));
      root.append(g);
      continue;
    }
    if (Math.abs(sw(p.outer) - sw(p.body)) > 0.5) g.append(svg('rect', { x: sx(p.outer), y: Y(top), width: sw(p.outer), height: top - bottom, fill: 'none', stroke: '#5b6676', 'stroke-dasharray': '3 3', 'stroke-width': 1, ...ns }));
    g.append(svg('rect', { x: sx(p.body), y: Y(top), width: sw(p.body), height: top - bottom, fill: colour, 'fill-opacity': p.envelope.form === 'pipe' ? 0.55 : 0.25, stroke: colour, 'stroke-width': 1.2, ...ns, class: 'outline' }));
    const lx = mid(p) + fs * 0.25;
    const ly = Y(zTop) - fs * 0.4;
    g.append(svg('text', { x: lx, y: ly, 'font-size': fs * 0.6, transform: `rotate(-90 ${lx} ${ly})`, fill: '#1d2430', 'font-weight': 600 }, p.id));
    g.append(svg('title', {}, `${p.id}: ${type?.name ?? ''}, ${on[0]!.id} to ${on[on.length - 1]!.id}`));
    root.append(g);
  }

  // Slabs, with the openings cut out, and the ceiling void line on each level.
  const openingAt = new Map<string, [number, number][]>();
  for (const o of res.openings) for (const lv of o.levels) openingAt.set(lv, o.rects.map((r) => span(r.rect)));
  const slabs: { id: string; top: number; depth: number }[] = levels.map((l) => ({ id: l.id, top: l.ffl, depth: l.slab }));
  slabs.push({ id: '', top: last.ffl + last.floorToFloor, depth: last.slabAbove });
  for (const s of slabs) {
    const holes = openingAt.get(s.id) ?? [];
    for (const [a, b] of solidSegments(-stub, W + stub, holes)) {
      root.append(svg('rect', { x: a, y: Y(s.top), width: b - a, height: s.depth, fill: '#c9ced6', stroke: '#1d2430', 'stroke-width': 1, ...ns, class: 'slab' }));
    }
    for (const [a, b] of holes) {
      root.append(svg('rect', { x: a, y: Y(s.top), width: b - a, height: s.depth, fill: 'none', stroke: OPENING_COLOUR, 'stroke-dasharray': '4 3', 'stroke-width': 1.2, ...ns, class: 'opening' }, svg('title', {}, `Slab opening at ${s.id}: ${mm(b - a)} wide`)));
    }
  }
  for (const l of levels) {
    if (l.ceilingVoid) {
      const z = l.ffl + l.clear - l.ceilingVoid;
      root.append(svg('line', { x1: -stub, y1: Y(z), x2: W + stub, y2: Y(z), stroke: '#8d99a6', 'stroke-dasharray': '8 4', 'stroke-width': 1, ...ns, class: 'ceiling' }));
    }
    // Level label on the left: ID and FFL.
    const tx = -stub - fs * 0.4;
    root.append(
      svg('line', { x1: -stub - labelW * 0.9, y1: Y(l.ffl), x2: -stub, y2: Y(l.ffl), stroke: '#1d2430', 'stroke-width': 1, ...ns }),
      svg('text', { x: tx, y: Y(l.ffl) - fs * 0.3, 'font-size': fs * 0.75, 'font-weight': 600, 'text-anchor': 'end' }, l.id),
      svg('text', { x: tx, y: Y(l.ffl) + fs * 0.9, 'font-size': fs * 0.55, 'text-anchor': 'end', fill: '#41505f' }, `FFL ${l.ffl >= 0 ? '+' : ''}${mm(l.ffl)}`),
    );
  }

  // Vertical zones: dampers, valve sets, branch kits, tap-offs, end zones, access panels.
  const byId = new Map<string, PlacedService>(services.map((p) => [p.id, p]));
  for (const z of res.zones) {
    const p = byId.get(z.serviceId);
    if (!p) continue;
    for (const lv of z.levels) {
      const l = geo.get(lv);
      if (!l) continue;
      const g = svg('g', { class: `zone z-${z.kind}`, 'data-svc': p.id });
      const stroke = z.tier === 'info' ? '#607d8b' : TIER_COLOUR[z.tier];
      if (z.kind === 'access-panel') {
        const zc = l.ffl + l.clear / 2;
        const h = fs * 1.2;
        g.append(
          svg('rect', { x: sx(p.body) + sw(p.body) * 0.15, y: Y(zc) - h / 2, width: sw(p.body) * 0.7, height: h, fill: '#fff', stroke, 'stroke-width': 1, ...ns }),
          svg('text', { x: mid(p), y: Y(zc) + fs * 0.2, 'font-size': fs * 0.5, 'text-anchor': 'middle' }, 'AP'),
        );
      } else {
        const b = l.ffl + z.bottom;
        const t = l.ffl + z.top;
        g.append(svg('rect', { x: sx(p.outer), y: Y(t), width: sw(p.outer), height: Math.max(0, t - b), fill: z.kind === 'end-zone' ? 'url(#sec-end)' : ZONE_FILL[z.kind], 'fill-opacity': 0.9, stroke, 'stroke-dasharray': z.kind === 'end-zone' ? '4 3' : undefined, 'stroke-width': 1.2, ...ns }));
        if (z.kind === 'damper') {
          // Damper symbol: a box with a diagonal across the duct.
          g.append(svg('path', { d: `M ${sx(p.body)} ${Y(t)} L ${sx(p.body) + sw(p.body)} ${Y(b)}`, stroke, 'stroke-width': 1, ...ns }));
        }
        if (sw(p.outer) > z.label.length * fs * 0.3) g.append(svg('text', { x: mid(p), y: Y((b + t) / 2) + fs * 0.2, 'font-size': fs * 0.5, 'text-anchor': 'middle', fill: '#1d2430' }, z.label));
      }
      g.append(svg('title', {}, `${p.id} at ${lv}: ${z.label}`));
      root.append(g);
    }
  }

  // Branch take-offs (D99): teed off at high level, or low with the set in a leg in the riser.
  const offsets = new Map<string, ReturnType<typeof highBranchOffsets>>();
  for (const d of res.branches) {
    const main = byId.get(d.main);
    const leg = d.leg ? byId.get(d.leg) : undefined;
    const p = leg ?? main;
    if (!p || !drawn(d)) continue;
    const type = library.types.find((t) => t.id === p.envelope.facts.service.type);
    for (const lv of d.levels) {
      const l = geo.get(lv);
      if (!l) continue;
      if (!offsets.has(lv)) offsets.set(lv, highBranchOffsets(res.branches, lv, byId, span, W, fs));
      const got = branchItems(d, l, main, leg, { span, W, fs, layer: 'svc-pipework', colour: type?.colour ?? '#555' }, offsets.get(lv)!.get(d));
      if (!got) continue;
      const what = fittingsText(d);
      const g = svg('g', { class: `branch${d.route === 'low' ? ' low' : ''}`, 'data-svc': p.id, 'data-branch': d.main });
      for (const it of got.items) g.append(itemSvg(it, Y));
      g.append(svg('title', {}, `${d.main} branch at ${lv}: ${d.size || 'size not given'}${what ? `, ${what}` : ''} - ${d.route === 'low' ? `teed off low, set in the vertical leg ${d.leg}` : 'teed off at high level, set in the horizontal'}`));
      root.append(g);
    }
  }

  // Overall width above the drawing, then the title block.
  const dimY = Y(zTop) - topLabels + fs * 0.6;
  root.append(
    svg('line', { x1: 0, y1: dimY, x2: W, y2: dimY, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    svg('path', { d: `M 0 ${dimY - fs * 0.4} V ${dimY + fs * 0.4} M ${W} ${dimY - fs * 0.4} V ${dimY + fs * 0.4}`, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    svg('text', { x: W / 2, y: dimY - fs * 0.4, 'font-size': fs * 0.8, 'font-weight': 600, 'text-anchor': 'middle' }, `${mm(W)} internal${side ? ' depth' : ''}`),
  );
  if (side) {
    const [l, r] = look === 'left' ? ['Door', 'Back wall'] : ['Back wall', 'Door'];
    root.append(
      svg('text', { x: 0, y: dimY + fs * 1.2, 'font-size': fs * 0.6, fill: '#5b6676' }, l),
      svg('text', { x: W, y: dimY + fs * 1.2, 'font-size': fs * 0.6, fill: '#5b6676', 'text-anchor': 'end' }, r),
    );
  }
  const ty = Y(zBottom) + fs * 1.5;
  const lines = [
    `${project.details.name}${project.details.number ? ` (${project.details.number})` : ''} - riser ${riser.id} ${riser.name}`,
    `Section looking at the ${look} wall${side ? ' (services on that side of the walkway)' : ''}, ${first.id} to ${last.id} - ${riser.fireStrategy === 'protected-shaft' ? 'protected shaft' : 'fire-stopped at every floor'} - mm, true to scale`,
    `Rulebook ${project.rules.rulebook.version} - ${project.details.date}`,
    DESIGN_AID_NOTE,
  ];
  root.append(
    svg('rect', { x: x0 + fs, y: ty, width: vbW - fs * 2, height: fs * 6, fill: '#fff', stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    ...lines.map((t, i) => svg('text', { x: x0 + fs * 1.6, y: ty + fs * (1.4 + i * 1.3), 'font-size': fs * (i === 0 ? 0.8 : 0.65), 'font-weight': i === 0 || i === 3 ? 600 : 400, fill: i === 3 ? '#b26a00' : '#1d2430' }, t)),
  );
  return root;
}
