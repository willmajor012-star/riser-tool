/**
 * Plan view (SPEC 9): true to scale, in mm. Back wall at the top, door line
 * (riser front) at the bottom. The sandbox (riser-tab.ts) drags services on it.
 */
import { partOffset, walkInSpace } from '../engine/geometry.ts';
import type { CheckResult, LevelPlan, Rect, RiserResult, SpareResult } from '../engine/types.ts';
import { labelSpots, visibleGapDims } from '../export/drawing/gaps.ts';
import { OPENING_COLOUR, TIER_COLOUR } from '../export/drawing/model.ts';
import { placedSizeText } from '../project/describe.ts';
import type { Project, Riser } from '../project/schema.ts';
import { DESIGN_AID_NOTE } from './constants.ts';
import { levelRange, mm, svg } from './dom.ts';
import { library } from './state.ts';

export { OPENING_COLOUR, TIER_COLOUR } from '../export/drawing/model.ts';

const sizeText = placedSizeText;

function shape(r: Rect, round: boolean, attrs: Record<string, unknown>, oval = false): SVGElement {
  if (round) return svg('circle', { cx: r.x + r.w / 2, cy: r.y + r.d / 2, r: r.w / 2, ...attrs });
  const rx = oval ? Math.min(r.w, r.d) / 2 : 0;
  return svg('rect', { x: r.x, y: r.y, width: r.w, height: r.d, rx, ry: rx, ...attrs });
}

const ns = { 'vector-effect': 'non-scaling-stroke' };

export interface PlanOptions {
  /** Keep this viewBox (while dragging, so the drawing doesn't rescale under the pointer). */
  frame?: string;
  /** Service selected in the sandbox. */
  selected?: string | null;
  /** Spare capacity to draw (dashed outlines). */
  spare?: SpareResult[];
}

export function planSvg(project: Project, riser: Riser, res: RiserResult, cfg: LevelPlan | undefined, squeezed: boolean, results: CheckResult[], opts: PlanOptions = {}): SVGSVGElement {
  const levelIds = project.levels.map((l) => l.id);
  const W = squeezed && res.sizePractical ? res.sizePractical.width : res.width;
  const D = squeezed && res.sizePractical ? res.sizePractical.depth : res.depth;
  const all = squeezed && res.practicalServices ? res.practicalServices : res.services;
  const ids = new Set(cfg?.serviceIds ?? all.map((p) => p.id));
  const shown = all.filter((p) => ids.has(p.id));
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

  const root = svg('svg', { class: 'plan', viewBox: opts.frame ?? `${x0} ${y0} ${vbW} ${vbH}`, role: 'img', 'aria-label': `Plan of riser ${riser.id}`, 'data-testid': 'plan', xmlns: 'http://www.w3.org/2000/svg' });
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

  // Walk-in working space (ACC-01, ACC-02, ELE-05): between the side-wall services, in front of the back-wall ones, to the door line.
  if (res.walkInZone && shown.length) {
    const zone = walkInSpace(shown, W, D);
    if (zone && zone.narrowest > 0) {
      // Stacked bands: down the left edges, back up the right edges.
      const pts = [...zone.bands.flatMap((r) => [[r.x, r.y], [r.x, r.y + r.d]]), ...[...zone.bands].reverse().flatMap((r) => [[r.x + r.w, r.y + r.d], [r.x + r.w, r.y]])];
      const sides = shown.some((p) => p.wall !== 'back');
      const label = sides ? `Walk-in walkway ${mm(zone.narrowest)} wide` : `Walk-in working space ${mm(zone.d)} deep`;
      const last = zone.bands[zone.bands.length - 1]!;
      root.append(
        svg('polygon', { points: pts.map((p) => p.join(',')).join(' '), fill: '#f1f8e9', stroke: TIER_COLOUR[res.walkInZone.tier === 'info' ? 'info' : res.walkInZone.tier], 'stroke-dasharray': '6 4', 'stroke-width': 1.2, ...ns, class: 'walkin-zone' }),
        svg('text', { x: last.x + fs * 0.5, y: D - fs * 0.5, 'font-size': fs * 0.7, fill: '#33691e' }, label),
      );
    }
  }

  // Future allowance (hatched)
  if (future && future.w > 0) {
    root.append(
      svg('rect', { x: future.x, y: future.y, width: future.w, height: future.d, fill: 'url(#hatch)', stroke: '#9aa5b1', 'stroke-width': 1, ...ns, class: 'future-zone' }),
      svg('text', { x: future.x + future.w / 2, y: future.y + future.d / 2, 'font-size': fs * 0.7, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#5b6676' }, 'Future'),
    );
  }

  // Spare capacity: where the largest of each kind would go (dashed).
  for (const sp of opts.spare ?? []) {
    for (const r of sp.rects) {
      root.append(
        svg('rect', { x: r.x, y: r.y, width: r.w, height: r.d, fill: '#fafafa', stroke: '#546e7a', 'stroke-dasharray': '5 3', 'stroke-width': 1.2, ...ns, class: 'spare-outline' }, svg('title', {}, `Spare capacity: ${sp.label} ${sp.size}`)),
      );
    }
    const first = sp.rects[0];
    if (first) root.append(svg('text', { x: first.x + first.w / 2, y: first.y + first.d / 2, 'font-size': fs * 0.55, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#37474f' }, `spare ${sp.size}`));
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
    const g = svg('g', { class: `svc${opts.selected === p.id ? ' selected' : ''}${p.locked ? ' locked' : ''}`, 'data-svc': p.id });
    // Grab area: at least a finger's width on screen round small services (sandbox).
    const hw = Math.max(p.outer.w / 2, fs * 0.7);
    const hd = Math.max(p.outer.d / 2, fs * 0.7);
    g.append(svg('rect', { x: p.cx - hw, y: p.cy - hd, width: hw * 2, height: hd * 2, fill: 'transparent', stroke: 'none', class: 'hit' }));
    if (e.form === 'vrf') {
      // Tray outline, then each insulated pipe at its place on the tray.
      g.append(svg('rect', { x: p.outer.x, y: p.outer.y, width: p.outer.w, height: p.outer.d, fill: colour, 'fill-opacity': 0.08, stroke: colour, 'stroke-width': 1.2, ...ns, class: 'outline' }));
      for (const part of e.parts ?? []) {
        const off = partOffset(p.wall, part);
        const cx = p.cx + off.dx;
        const cy = p.cy + off.dy;
        g.append(
          svg('circle', { cx, cy, r: part.insulated / 2, fill: colour, 'fill-opacity': 0.18, stroke: colour, 'stroke-width': 0.8, ...ns }, svg('title', {}, `${part.label}: ${part.od} OD, ${mm(part.insulated)} insulated`)),
          svg('circle', { cx, cy, r: part.od / 2, fill: colour, 'fill-opacity': 0.8, ...ns }),
        );
      }
    } else {
      const joints = Math.abs(p.outer.w - (p.insulated ?? p.body).w) > 0.5 || Math.abs(p.outer.d - (p.insulated ?? p.body).d) > 0.5;
      if (joints) g.append(shape(p.outer, round, { fill: 'none', stroke: '#5b6676', 'stroke-dasharray': '3 3', 'stroke-width': 1, ...ns, class: 'outline' }, e.oval));
      if (p.insulated) g.append(shape(p.insulated, round, { fill: colour, 'fill-opacity': 0.18, stroke: colour, 'stroke-width': 1, ...ns, class: joints ? '' : 'outline' }, e.oval));
      const opacity = e.form === 'pipe' ? 0.75 : e.form === 'busbar' || e.form === 'panel' || e.form === 'equipment' ? 0.5 : e.form === 'duct' ? 0.3 : 0.15;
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
      // Board door swing in front of the board (ELE-06), on the side it faces.
      const b = p.body;
      const leaf = e.facts.doorLeaf;
      const d =
        p.wall === 'left'
          ? `M ${b.x + b.w} ${b.y + b.d} L ${b.x + b.w + leaf} ${b.y + b.d} A ${leaf} ${leaf} 0 0 0 ${b.x + b.w} ${b.y + b.d - leaf}`
          : p.wall === 'right'
            ? `M ${b.x} ${b.y} L ${b.x - leaf} ${b.y} A ${leaf} ${leaf} 0 0 0 ${b.x} ${b.y + leaf}`
            : `M ${b.x} ${b.y + b.d} L ${b.x} ${b.y + b.d + leaf} A ${leaf} ${leaf} 0 0 0 ${b.x + leaf} ${b.y + b.d}`;
      g.append(svg('path', { d, fill: 'none', stroke: colour, 'stroke-dasharray': '4 3', 'stroke-width': 1, ...ns, class: 'door-swing' }));
    }
    // Label inside when it fits, else turned 90 degrees and hung below the service (tight pipework).
    const halo = { stroke: '#fff', 'stroke-width': fs * 0.18, 'paint-order': 'stroke', 'stroke-linejoin': 'round' };
    const fits = p.outer.w >= Math.max(p.id.length, sizeText(p).length) * fs * 0.5;
    if (fits) {
      g.append(
        svg('text', { x: p.cx, y: p.cy - fs * 0.1, 'font-size': fs * 0.8, 'font-weight': 600, 'text-anchor': 'middle', fill: '#1d2430', class: 'label', ...halo }, p.id),
        svg('text', { x: p.cx, y: p.cy + fs * 0.8, 'font-size': fs * 0.65, 'text-anchor': 'middle', fill: '#41505f', ...halo }, sizeText(p)),
      );
    } else if (p.wall !== 'back') {
      // Side wall: beside the service, on the walkway side.
      const left = p.wall === 'left';
      g.append(svg('text', { x: left ? p.outer.x + p.outer.w + fs * 0.3 : p.outer.x - fs * 0.3, y: p.cy, 'font-size': fs * 0.6, 'text-anchor': left ? 'start' : 'end', 'dominant-baseline': 'middle', fill: '#1d2430', class: 'label', ...halo }, svg('tspan', { 'font-weight': 600 }, p.id), ` ${sizeText(p)}`));
    } else {
      const lx = p.cx + fs * 0.25;
      const ly = p.outer.y + p.outer.d + fs * 0.3;
      g.append(svg('text', { x: lx, y: ly, 'font-size': fs * 0.6, transform: `rotate(90 ${lx} ${ly})`, fill: '#1d2430', class: 'label', ...halo }, svg('tspan', { 'font-weight': 600 }, p.id), ` ${sizeText(p)}`));
    }
    if (p.locked) {
      // Padlock: locked where the user put it.
      const lx = p.outer.x + fs * 0.15;
      const ly = p.outer.y + fs * 0.15;
      const u = fs * 0.5;
      g.append(
        svg(
          'g',
          { class: 'lock-mark', transform: `translate(${lx} ${ly})` },
          svg('path', { d: `M ${u * 0.25} ${u * 0.5} V ${u * 0.3} A ${u * 0.25} ${u * 0.25} 0 0 1 ${u * 0.75} ${u * 0.3} V ${u * 0.5}`, fill: 'none', stroke: '#37474f', 'stroke-width': u * 0.12 }),
          svg('rect', { x: 0, y: u * 0.5, width: u, height: u * 0.6, rx: u * 0.08, fill: '#37474f' }),
        ),
      );
    }
    const wallText = p.wall === 'back' ? '' : `, on the ${p.wall}-hand wall`;
    g.append(svg('title', {}, `${p.id}: ${type?.name ?? e.facts.service.type}, ${sizeText(p)}, overall ${mm(e.outer.w)}${round ? ' dia' : ` x ${mm(e.outer.d)}`}${wallText}${p.locked ? ' (locked)' : ''}`));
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

  // Gap dimensions, coloured by result (only those worth drawing: see visibleGapDims).
  const gapDims = visibleGapDims(results, shown, W, D, squeezed);
  const spots = labelSpots(gapDims, fs, (d) => mm(d.value));
  gapDims.forEach((d, i) => {
    const c = TIER_COLOUR[d.tier];
    const horiz = d.y1 === d.y2;
    const t = fs * 0.35;
    // Click to type the gap (D96): the dimension carries what the editor needs.
    const g = svg('g', { class: 'dim', 'data-key': d.key, 'data-dim': JSON.stringify(d) }, svg('title', {}, `${mm(d.value)} mm - click to type the gap`));
    g.append(
      svg('line', { x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, stroke: c, 'stroke-width': 1.4, ...ns }),
      horiz
        ? svg('path', { d: `M ${d.x1} ${d.y1 - t} V ${d.y1 + t} M ${d.x2} ${d.y2 - t} V ${d.y2 + t}`, stroke: c, 'stroke-width': 1.4, ...ns })
        : svg('path', { d: `M ${d.x1 - t} ${d.y1} H ${d.x1 + t} M ${d.x2 - t} ${d.y2} H ${d.x2 + t}`, stroke: c, 'stroke-width': 1.4, ...ns }),
      svg(
        'text',
        { x: spots[i]!.x, y: spots[i]!.y, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': fs * 0.6, fill: c, stroke: '#fff', 'stroke-width': fs * 0.15, 'paint-order': 'stroke' },
        mm(d.value),
      ),
    );
    root.append(g);
  });

  // Overall dimensions
  const dimY = -wall - fs * 1.2;
  const dimX = -wall - fs * 1.2;
  // Overall size: click to type the riser's internal size (D97).
  const hit = fs * 0.9;
  root.append(
    svg(
      'g',
      { class: 'dim-overall', 'data-size': 'width', 'data-value': W },
      svg('title', {}, `Internal width ${mm(W)} mm - click to type the riser size`),
      svg('rect', { x: 0, y: dimY - hit * 1.6, width: W, height: hit * 2.2, fill: 'transparent' }),
      svg('line', { x1: 0, y1: dimY, x2: W, y2: dimY, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
      svg('path', { d: `M 0 ${dimY - fs * 0.4} V ${dimY + fs * 0.4} M ${W} ${dimY - fs * 0.4} V ${dimY + fs * 0.4}`, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
      svg('text', { x: W / 2, y: dimY - fs * 0.4, 'font-size': fs * 0.85, 'font-weight': 600, 'text-anchor': 'middle', 'data-testid': 'plan-width' }, mm(W)),
    ),
    svg(
      'g',
      { class: 'dim-overall', 'data-size': 'depth', 'data-value': D },
      svg('title', {}, `Internal depth ${mm(D)} mm - click to type the riser size`),
      svg('rect', { x: dimX - hit * 1.6, y: 0, width: hit * 2.2, height: D, fill: 'transparent' }),
      svg('line', { x1: dimX, y1: 0, x2: dimX, y2: D, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
      svg('path', { d: `M ${dimX - fs * 0.4} 0 H ${dimX + fs * 0.4} M ${dimX - fs * 0.4} ${D} H ${dimX + fs * 0.4}`, stroke: '#1d2430', 'stroke-width': 1, ...ns }),
      svg('text', { x: dimX - fs * 0.4, y: D / 2, 'font-size': fs * 0.85, 'font-weight': 600, 'text-anchor': 'middle', transform: `rotate(-90 ${dimX - fs * 0.4} ${D / 2})`, 'data-testid': 'plan-depth' }, mm(D)),
    ),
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
