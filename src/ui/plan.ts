/**
 * Plan view (SPEC 9): true to scale, in mm. Back wall at the top, door line
 * (riser front) at the bottom. Read-only in Phase 1; dragging comes in Phase 4.
 */
import type { CheckResult, LevelPlan, PlacedService, Rect, RiserResult, Tier } from '../engine/types.ts';
import type { Project, Riser } from '../project/schema.ts';
import { DESIGN_AID_NOTE } from './constants.ts';
import { levelRange, mm, svg } from './dom.ts';
import { library } from './state.ts';

/** Slab openings: not a pass or fail, so not a RAG colour. */
export const OPENING_COLOUR = '#00838f';

export const TIER_COLOUR: Record<Tier, string> = { red: '#c62828', 'needs-value': '#7b1fa2', amber: '#e08a00', green: '#2e7d32', info: '#607d8b' };

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 0;

function sizeText(p: PlacedService): string {
  const e = p.envelope;
  const s = e.facts.service;
  switch (e.form) {
    case 'duct':
      return e.round ? `Ø${mm(s.diameter)}` : `${mm(s.width)} x ${mm(s.depth)}`;
    case 'pipe':
      return s.dn ? `DN${s.dn}` : `${mm(s.od)} OD`;
    case 'vrf':
      return `${mm(e.outer.w)} tray`;
    case 'busbar':
      return s.rating && !(s.width && s.depth) ? `${mm(s.rating)} A` : `${mm(e.body.w)} x ${mm(e.body.d)}`;
    case 'tray':
      return `${mm(e.body.w)} tray`;
    default:
      return `${mm(e.body.w)} x ${mm(e.body.d)}`;
  }
}

interface Dim {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tier: Tier;
  value: number;
  key: string;
}

/** Gap dimensions from the check results, measured in the layout shown. */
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
        dims.push({ x1: l.x + l.w, y1: y, x2: rr.x, y2: y, tier: tierFor(r, gap), value: gap, key: r.key });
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

function shape(r: Rect, round: boolean, attrs: Record<string, unknown>, oval = false): SVGElement {
  if (round) return svg('circle', { cx: r.x + r.w / 2, cy: r.y + r.d / 2, r: r.w / 2, ...attrs });
  const rx = oval ? Math.min(r.w, r.d) / 2 : 0;
  return svg('rect', { x: r.x, y: r.y, width: r.w, height: r.d, rx, ry: rx, ...attrs });
}

const ns = { 'vector-effect': 'non-scaling-stroke' };

export function planSvg(project: Project, riser: Riser, res: RiserResult, cfg: LevelPlan | undefined, squeezed: boolean, results: CheckResult[]): SVGSVGElement {
  const levelIds = project.levels.map((l) => l.id);
  const W = squeezed && res.sizePractical ? res.sizePractical.width : res.width;
  const D = squeezed && res.sizePractical ? res.sizePractical.depth : res.depth;
  const all = squeezed && res.practicalServices ? res.practicalServices : res.services;
  const ids = new Set(cfg?.serviceIds ?? all.map((p) => p.id));
  const shown = all.filter((p) => ids.has(p.id));
  const byId = new Map(shown.map((p) => [p.id, p]));
  const front = res.frontZone?.depth ?? 0;
  const future = squeezed ? res.practicalFutureZone : res.futureZone;

  const E = Math.max(W, D + front, 600); // not-a-rule: minimum drawing extent, display only
  const fs = E / 42;
  const wall = fs * 1.2;
  const margin = fs * 4;
  const titleH = fs * 9;
  const x0 = -margin;
  const y0 = -margin;
  const vbW = W + margin * 2;
  const vbH = D + front + margin * 2 + titleH;

  const root = svg('svg', { class: 'plan', viewBox: `${x0} ${y0} ${vbW} ${vbH}`, role: 'img', 'aria-label': `Plan of riser ${riser.id}`, 'data-testid': 'plan', xmlns: 'http://www.w3.org/2000/svg' });
  root.append(
    svg(
      'defs',
      {},
      svg('pattern', { id: 'hatch', patternUnits: 'userSpaceOnUse', width: fs * 0.8, height: fs * 0.8, patternTransform: 'rotate(45)' }, svg('line', { x1: 0, y1: 0, x2: 0, y2: fs * 0.8, stroke: '#9aa5b1', 'stroke-width': fs * 0.08 })),
      svg('pattern', { id: 'wallhatch', patternUnits: 'userSpaceOnUse', width: fs * 0.5, height: fs * 0.5, patternTransform: 'rotate(45)' }, svg('line', { x1: 0, y1: 0, x2: 0, y2: fs * 0.5, stroke: '#5b6676', 'stroke-width': fs * 0.1 })),
    ),
  );

  // Front access zone outside the door (dashed)
  if (front > 0) {
    root.append(
      svg('rect', { x: 0, y: D, width: W, height: front, fill: '#eef5ff', stroke: TIER_COLOUR[res.frontZone!.tier === 'info' ? 'info' : res.frontZone!.tier], 'stroke-dasharray': '6 4', 'stroke-width': 1.2, ...ns, class: 'front-zone' }),
      svg('text', { x: W / 2, y: D + front / 2, 'font-size': fs * 0.8, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#41618a' }, `Front access zone ${mm(front)} (ACC-04)`),
    );
  }

  // Future allowance (hatched)
  if (future && future.w > 0) {
    root.append(
      svg('rect', { x: future.x, y: future.y, width: future.w, height: future.d, fill: 'url(#hatch)', stroke: '#9aa5b1', 'stroke-width': 1, ...ns, class: 'future-zone' }),
      svg('text', { x: future.x + future.w / 2, y: Math.min(D - fs, future.d / 2), 'font-size': fs * 0.7, 'text-anchor': 'middle', fill: '#5b6676' }, 'Future'),
    );
  }

  // Walk-in working space: from the deepest service to the door line (ACC-01, ACC-02, ELE-05).
  if (res.walkInZone && shown.length) {
    const deepest = Math.max(...shown.map((p) => p.outer.y + p.outer.d));
    const depth = D - deepest;
    if (depth > 0) {
      root.append(
        svg('rect', { x: 0, y: deepest, width: W, height: depth, fill: '#f1f8e9', stroke: TIER_COLOUR[res.walkInZone.tier === 'info' ? 'info' : res.walkInZone.tier], 'stroke-dasharray': '6 4', 'stroke-width': 1.2, ...ns, class: 'walkin-zone' }),
        svg('text', { x: fs * 0.5, y: D - fs * 0.5, 'font-size': fs * 0.7, fill: '#33691e' }, `Walk-in working space ${mm(depth)} deep`),
      );
    }
  }

  // Walls (left, back, right) and the door line
  root.append(
    svg('path', { d: `M ${-wall} ${D} V ${-wall} H ${W + wall} V ${D} H ${W} V 0 H 0 V ${D} Z`, fill: 'url(#wallhatch)', stroke: '#1d2430', 'stroke-width': 1.5, ...ns }),
    svg('line', { x1: -wall, y1: D, x2: W + wall, y2: D, stroke: '#1d2430', 'stroke-width': 1.5, 'stroke-dasharray': '10 5', ...ns }),
    svg('text', { x: W - fs * 0.3, y: D + fs * 0.9, 'font-size': fs * 0.65, 'text-anchor': 'end', fill: '#1d2430' }, 'Door line (riser front)'),
  );

  // Services
  for (const p of shown) {
    const e = p.envelope;
    const type = library.types.find((t) => t.id === e.facts.service.type);
    const colour = type?.colour ?? '#555';
    const round = e.round;
    const g = svg('g', { class: 'svc', 'data-svc': p.id });
    if (e.form === 'vrf') {
      // Tray outline, then each insulated pipe at its place on the tray.
      g.append(svg('rect', { x: p.outer.x, y: p.outer.y, width: p.outer.w, height: p.outer.d, fill: colour, 'fill-opacity': 0.08, stroke: colour, 'stroke-width': 1.2, ...ns, class: 'outline' }));
      for (const part of e.parts ?? []) {
        const cx = p.cx + part.dx;
        const cy = p.cy + part.dy;
        g.append(
          svg('circle', { cx, cy, r: part.insulated / 2, fill: colour, 'fill-opacity': 0.18, stroke: colour, 'stroke-width': 0.8, ...ns }, svg('title', {}, `${part.label}: ${part.od} OD, ${mm(part.insulated)} insulated`)),
          svg('circle', { cx, cy, r: part.od / 2, fill: colour, 'fill-opacity': 0.8, ...ns }),
        );
      }
    } else {
      const joints = Math.abs(p.outer.w - (p.insulated ?? p.body).w) > 0.5 || Math.abs(p.outer.d - (p.insulated ?? p.body).d) > 0.5;
      if (joints) g.append(shape(p.outer, round, { fill: 'none', stroke: '#5b6676', 'stroke-dasharray': '3 3', 'stroke-width': 1, ...ns, class: 'outline' }, e.oval));
      if (p.insulated) g.append(shape(p.insulated, round, { fill: colour, 'fill-opacity': 0.18, stroke: colour, 'stroke-width': 1, ...ns, class: joints ? '' : 'outline' }, e.oval));
      const opacity = e.form === 'pipe' ? 0.75 : e.form === 'busbar' || e.form === 'panel' ? 0.5 : e.form === 'duct' ? 0.3 : 0.15;
      g.append(shape(p.body, round, { fill: colour, 'fill-opacity': opacity, stroke: colour, 'stroke-width': 1.5, ...ns, class: joints || p.insulated ? '' : 'outline' }, e.oval));
    }
    if (e.form === 'duct' && !round && !e.oval) {
      const b = p.body;
      g.append(svg('path', { d: `M ${b.x} ${b.y} L ${b.x + b.w} ${b.y + b.d} M ${b.x + b.w} ${b.y} L ${b.x} ${b.y + b.d}`, stroke: colour, 'stroke-width': 0.8, 'stroke-opacity': 0.6, ...ns }));
    }
    if (e.form === 'duct' && e.facts.damper) {
      // Fire damper tag in the duct's back right corner.
      const b = p.body;
      g.append(
        svg('rect', { x: b.x + b.w - fs * 1.6, y: b.y + fs * 0.2, width: fs * 1.4, height: fs * 0.9, fill: '#fff3e0', stroke: '#e08a00', 'stroke-width': 1, ...ns, class: 'damper-tag' }),
        svg('text', { x: b.x + b.w - fs * 0.9, y: b.y + fs * 0.85, 'font-size': fs * 0.55, 'text-anchor': 'middle', fill: '#8a4b00', 'font-weight': 600 }, 'FD'),
      );
    }
    if (e.form === 'panel' && e.facts.doorLeaf) {
      // Board door swing in front of the board (ELE-06).
      const b = p.body;
      const leaf = e.facts.doorLeaf;
      const hy = b.y + b.d;
      g.append(svg('path', { d: `M ${b.x} ${hy} L ${b.x} ${hy + leaf} A ${leaf} ${leaf} 0 0 0 ${b.x + leaf} ${hy}`, fill: 'none', stroke: colour, 'stroke-dasharray': '4 3', 'stroke-width': 1, ...ns, class: 'door-swing' }));
    }
    // Label inside when it fits, else turned 90 degrees and hung below the service (tight pipework).
    const halo = { stroke: '#fff', 'stroke-width': fs * 0.18, 'paint-order': 'stroke', 'stroke-linejoin': 'round' };
    const fits = p.outer.w >= Math.max(p.id.length, sizeText(p).length) * fs * 0.5;
    if (fits) {
      g.append(
        svg('text', { x: p.cx, y: p.cy - fs * 0.1, 'font-size': fs * 0.8, 'font-weight': 600, 'text-anchor': 'middle', fill: '#1d2430', class: 'label', ...halo }, p.id),
        svg('text', { x: p.cx, y: p.cy + fs * 0.8, 'font-size': fs * 0.65, 'text-anchor': 'middle', fill: '#41505f', ...halo }, sizeText(p)),
      );
    } else {
      const lx = p.cx + fs * 0.25;
      const ly = p.outer.y + p.outer.d + fs * 0.3;
      g.append(svg('text', { x: lx, y: ly, 'font-size': fs * 0.6, transform: `rotate(90 ${lx} ${ly})`, fill: '#1d2430', class: 'label', ...halo }, svg('tspan', { 'font-weight': 600 }, p.id), ` ${sizeText(p)}`));
    }
    g.append(svg('title', {}, `${p.id}: ${type?.name ?? e.facts.service.type}, ${sizeText(p)}, overall ${mm(p.outer.w)}${round ? ' dia' : ` x ${mm(p.outer.d)}`}`));
    root.append(g);
  }

  // Slab openings at these levels (fire-stopped risers), dashed red. Drawn for the recommended layout they were sized on.
  if (!squeezed) {
    const seen = new Set<string>();
    for (const o of res.openings.filter((x) => x.mode !== 'shaft' && (!cfg || x.levels.some((l) => cfg.levels.includes(l))))) {
      for (const { rect } of o.rects) {
        const k = `${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.w)},${Math.round(rect.d)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        root.append(svg('rect', { x: rect.x, y: rect.y, width: rect.w, height: rect.d, fill: 'none', stroke: OPENING_COLOUR, 'stroke-dasharray': '2 4', 'stroke-width': 1.4, ...ns, class: 'opening' }, svg('title', {}, `Slab opening ${mm(rect.w)} x ${mm(rect.d)} (${levelRange(o.levels, levelIds)})`)));
      }
    }
  }

  // Gap dimensions, coloured by result. Green ones are drawn only to the nearest
  // neighbour (a service with something between it and the wall still gets its
  // check, but no long dimension across the drawing).
  const between = (d: Dim) => {
    if (d.y1 !== d.y2) return false;
    const [a, b] = d.x1 < d.x2 ? [d.x1, d.x2] : [d.x2, d.x1];
    return shown.some((p) => p.outer.x >= a - 0.5 && p.outer.x + p.outer.w <= b + 0.5);
  };
  const dims = gapDims(results, byId, W, D, squeezed);
  // Green gaps to the door line: only the tightest one (the rest add a forest of lines).
  const fronts = dims.filter((d) => d.tier === 'green' && d.key.endsWith(':front'));
  const tightest = fronts.reduce<Dim | null>((m, d) => (!m || d.value < m.value ? d : m), null);
  for (const d of dims) {
    if (d.tier === 'green' && between(d)) continue;
    if (fronts.includes(d) && d !== tightest) continue;
    const c = TIER_COLOUR[d.tier];
    const horiz = d.y1 === d.y2;
    const t = fs * 0.35;
    const g = svg('g', { class: 'dim', 'data-key': d.key });
    g.append(
      svg('line', { x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, stroke: c, 'stroke-width': 1.4, ...ns }),
      horiz
        ? svg('path', { d: `M ${d.x1} ${d.y1 - t} V ${d.y1 + t} M ${d.x2} ${d.y2 - t} V ${d.y2 + t}`, stroke: c, 'stroke-width': 1.4, ...ns })
        : svg('path', { d: `M ${d.x1 - t} ${d.y1} H ${d.x1 + t} M ${d.x2 - t} ${d.y2} H ${d.x2 + t}`, stroke: c, 'stroke-width': 1.4, ...ns }),
      svg(
        'text',
        { ...(horiz ? { x: (d.x1 + d.x2) / 2, y: d.y1 - fs * 0.35, 'text-anchor': 'middle' } : { x: d.x1 - fs * 0.25, y: (d.y1 + d.y2) / 2, 'text-anchor': 'end', 'dominant-baseline': 'middle' }), 'font-size': fs * 0.6, fill: c, stroke: '#fff', 'stroke-width': fs * 0.15, 'paint-order': 'stroke' },
        mm(d.value),
      ),
    );
    root.append(g);
  }

  // Overall dimensions
  const dimY = -wall - fs * 1.2;
  const dimX = -wall - fs * 1.2;
  root.append(
    svg('line', { x1: 0, y1: dimY, x2: W, y2: dimY, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    svg('path', { d: `M 0 ${dimY - fs * 0.4} V ${dimY + fs * 0.4} M ${W} ${dimY - fs * 0.4} V ${dimY + fs * 0.4}`, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    svg('text', { x: W / 2, y: dimY - fs * 0.4, 'font-size': fs * 0.85, 'font-weight': 600, 'text-anchor': 'middle', 'data-testid': 'plan-width' }, mm(W)),
    svg('line', { x1: dimX, y1: 0, x2: dimX, y2: D, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    svg('path', { d: `M ${dimX - fs * 0.4} 0 H ${dimX + fs * 0.4} M ${dimX - fs * 0.4} ${D} H ${dimX + fs * 0.4}`, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    svg('text', { x: dimX - fs * 0.4, y: D / 2, 'font-size': fs * 0.85, 'font-weight': 600, 'text-anchor': 'middle', transform: `rotate(-90 ${dimX - fs * 0.4} ${D / 2})`, 'data-testid': 'plan-depth' }, mm(D)),
  );

  // Scale bar under the drawing, then the title block
  const sy = D + front + fs * 1.6;
  const ty = sy + fs * 1.4;
  const steps = [100, 200, 250, 500, 1000, 2000, 5000]; // not-a-rule: scale bar lengths, display only
  const bar = steps.find((s) => s >= W / 4) ?? steps[steps.length - 1]!;
  const cfgLevels = cfg ? levelRange(cfg.levels, levelIds) : '';
  const lines = [
    `${project.details.name}${project.details.number ? ` (${project.details.number})` : ''} - riser ${riser.id} ${riser.name}`,
    `Plan${cfgLevels ? `, ${cfgLevels}` : ''} - ${squeezed ? 'squeezed to practical minimums' : res.mode === 'size' ? 'at recommended clearances' : 'existing riser'} - mm, true to scale`,
    `Rulebook ${project.rules.rulebook.version} - ${project.details.date}`,
    DESIGN_AID_NOTE,
  ];
  root.append(
    svg(
      'g',
      { transform: `translate(${W - bar} ${sy})`, class: 'scale-bar' },
      svg('rect', { x: 0, y: 0, width: bar / 2, height: fs * 0.3, fill: '#1d2430' }),
      svg('rect', { x: bar / 2, y: 0, width: bar / 2, height: fs * 0.3, fill: '#fff', stroke: '#1d2430', 'stroke-width': 1, ...ns }),
      svg('text', { x: 0, y: -fs * 0.25, 'font-size': fs * 0.55 }, '0'),
      svg('text', { x: bar, y: -fs * 0.25, 'font-size': fs * 0.55, 'text-anchor': 'end' }, `${bar} mm`),
    ),
    svg('rect', { x: -margin + fs, y: ty, width: vbW - fs * 2, height: fs * 6, fill: '#fff', stroke: '#1d2430', 'stroke-width': 1, ...ns }),
    ...lines.map((t, i) => svg('text', { x: -margin + fs * 1.6, y: ty + fs * (1.4 + i * 1.3), 'font-size': fs * (i === 0 ? 0.85 : 0.7), 'font-weight': i === 0 || i === 3 ? 600 : 400, fill: i === 3 ? '#b26a00' : '#1d2430' }, t)),
  );
  return root;
}
