/**
 * Plan drawing for the exports (SPEC 9): the same content as the screen plan
 * (src/ui/plan.ts), as a display list in model mm with y up. The back wall is
 * at the top (y = depth), the door line at y = 0, the front access zone below.
 */
import { partOffset, walkInSpace } from '../../engine/geometry.ts';
import type { CheckResult, LevelPlan, PlacedService, RiserResult, ServiceLibrary, SpareResult } from '../../engine/types.ts';
import { placedSizeText } from '../../project/describe.ts';
import type { Project, Riser } from '../../project/schema.ts';
import { levelRange } from '../../ui/dom.ts';
import { labelSpots, visibleGapDims } from './gaps.ts';
import { hatchLines, INK, OPENING_COLOUR, pen, stadium, TIER_COLOUR, type Drawing, type Item, type LayerId, type LegendEntry, type Markup, type PlanRect, type Pt } from './model.ts';

/** Paper text unit for plans, mm (labels are 0.6 to 0.85 of it). */
export const PLAN_TEXT = 3; // not-a-rule: drawing style, paper mm

const mm = (n: number | undefined) => (n === undefined || Number.isNaN(n) ? '' : String(Math.round(n)));

export interface PlanDrawingInput {
  project: Project;
  riser: Riser;
  res: RiserResult;
  cfg?: LevelPlan;
  /** Results for this configuration's levels. */
  results: CheckResult[];
  library: ServiceLibrary;
  /** Scale 1:denom. */
  denom: number;
  squeezed?: boolean;
  /** Spare capacity outlines (on a layer that starts hidden). */
  spare?: SpareResult[];
}

export const DISCIPLINE_LAYER: Record<string, LayerId> = {
  ductwork: 'svc-ductwork',
  pipework: 'svc-pipework',
  refrigerant: 'svc-refrigerant',
  electrical: 'svc-electrical',
  containment: 'svc-containment',
};

export function planDrawing(input: PlanDrawingInput): Drawing {
  const { project, riser, res, cfg, results, library, denom } = input;
  const squeezed = !!input.squeezed;
  const levelIds = project.levels.map((l) => l.id);
  const W = squeezed && res.sizePractical ? res.sizePractical.width : res.width;
  const D = squeezed && res.sizePractical ? res.sizePractical.depth : res.depth;
  const all = squeezed && res.practicalServices ? res.practicalServices : res.services;
  const ids = new Set(cfg?.serviceIds ?? all.map((p) => p.id));
  const shown = all.filter((p) => ids.has(p.id));
  const front = res.frontZone?.depth ?? 0;
  const future = squeezed ? res.practicalFutureZone : res.futureZone;
  const fs = PLAN_TEXT * denom;
  const wall = fs * 1.2;

  // Engine plan (y from the back wall) to model (y up, door line at 0).
  const Y = (y: number) => D - y;
  const R = (r: PlanRect) => ({ x: r.x, y: D - (r.y + r.d), w: r.w, h: r.d });
  const items: Item[] = [];
  const markups: Markup[] = [];
  const text = (layer: LayerId, x: number, y: number, t: string, size: number, o: Partial<Extract<Item['shape'], { type: 'text' }>> = {}, colour = INK): Item => ({
    layer,
    shape: { type: 'text', x, y, text: t, height: size, anchor: 'start', ...o },
    fill: { colour, opacity: 1 },
  });
  const line = (layer: LayerId, pts: Pt[], p: Item['stroke'], closed = false): Item => ({ layer, shape: { type: 'poly', pts, closed }, stroke: p });
  // Unique markup names across the file: one plan per floor configuration repeats services.
  const cfgTag = cfg && res.configurations.length > 1 ? `@${cfg.levels[0]}` : '';
  const key = (k: string) => `${riser.id}${cfgTag}/${k}`;
  const where = cfg ? levelRange(cfg.levels, levelIds) : '';

  // Front access zone outside the door.
  if (front > 0) {
    const tier = res.frontZone!.tier;
    const r = { x: 0, y: -front, w: W, h: front };
    const stroke = pen(TIER_COLOUR[tier], 1.2, [6, 4]);
    markups.push({
      key: key('front-zone'),
      subject: 'Front access zone',
      label: 'Front access',
      contents: `Front access zone ${mm(front)} deep outside the door (ACC-04)${where ? `, ${where}` : ''}.`,
      layer: 'zone-front',
      colour: stroke.colour,
      shape: { type: 'rect', ...r },
      dash: stroke.dash,
      items: [
        { layer: 'zone-front', shape: { type: 'rect', ...r }, stroke, fill: { colour: '#eef5ff', opacity: 1 } },
        text('zone-front', W / 2, -front / 2, `Front access zone ${mm(front)} (ACC-04)`, fs * 0.8, { anchor: 'middle', middle: true }, '#41618a'),
      ],
    });
  }

  // Walk-in working space (ACC-01, ACC-02, ELE-05).
  if (res.walkInZone && shown.length) {
    const zone = walkInSpace(shown, W, D);
    if (zone && zone.narrowest > 0) {
      const pts: Pt[] = [...zone.bands.flatMap((r): Pt[] => [[r.x, Y(r.y)], [r.x, Y(r.y + r.d)]]), ...[...zone.bands].reverse().flatMap((r): Pt[] => [[r.x + r.w, Y(r.y + r.d)], [r.x + r.w, Y(r.y)]])];
      const sides = shown.some((p) => p.wall !== 'back');
      const label = sides ? `Walk-in walkway ${mm(zone.narrowest)} wide` : `Walk-in working space ${mm(zone.d)} deep`;
      const last = zone.bands[zone.bands.length - 1]!;
      const stroke = pen(TIER_COLOUR[res.walkInZone.tier], 1.2, [6, 4]);
      markups.push({
        key: key('walk-in'),
        subject: 'Walk-in working space',
        label: 'Walk-in',
        contents: `${label} (ACC-01, ACC-02, ELE-05)${where ? `, ${where}` : ''}.`,
        layer: 'zone-walkin',
        colour: stroke.colour,
        shape: { type: 'poly', pts },
        dash: stroke.dash,
        items: [
          { layer: 'zone-walkin', shape: { type: 'poly', pts, closed: true }, stroke, fill: { colour: '#f1f8e9', opacity: 1 } },
          text('zone-walkin', last.x + fs * 0.5, fs * 0.5, label, fs * 0.7, {}, '#33691e'),
        ],
      });
    }
  }

  // Future allowance (hatched).
  if (future && future.w > 0) {
    const r = R(future);
    const grey = pen('#9aa5b1', 1);
    markups.push({
      key: key('future'),
      subject: 'Future allowance',
      label: 'Future',
      contents: `Future allowance ${mm(future.w)} x ${mm(future.d)}${where ? `, ${where}` : ''}.`,
      layer: 'zone-future',
      colour: grey.colour,
      shape: { type: 'rect', ...r },
      items: [
        { layer: 'zone-future', shape: { type: 'rect', ...r }, stroke: grey },
        ...hatchLines(r, fs * 0.8, 1).map((l) => line('zone-future', l, pen('#9aa5b1', 0.6))),
        text('zone-future', r.x + r.w / 2, r.y + r.h / 2, 'Future', fs * 0.7, { anchor: 'middle', middle: true, halo: true }, '#5b6676'),
      ],
    });
  }

  // Spare capacity: where the largest of each kind would go (dashed; the layer starts hidden).
  for (const sp of input.spare ?? []) {
    sp.rects.forEach((pr, i) => {
      const r = R(pr);
      const stroke = pen('#546e7a', 1.2, [5, 3]);
      markups.push({
        key: key(`spare/${sp.probe}/${i + 1}`),
        subject: 'Spare capacity',
        label: 'Spare',
        contents: `Spare capacity: ${sp.label} ${sp.size ?? ''}${where ? `, ${where}` : ''}.`,
        layer: 'zone-spare',
        colour: stroke.colour,
        shape: { type: 'rect', ...r },
        dash: stroke.dash,
        items: [
          { layer: 'zone-spare', shape: { type: 'rect', ...r }, stroke, fill: { colour: '#fafafa', opacity: 1 } },
          ...(i === 0 ? [text('zone-spare', r.x + r.w / 2, r.y + r.h / 2, `spare ${sp.size}`, fs * 0.55, { anchor: 'middle', middle: true }, '#37474f')] : []),
        ],
      });
    });
  }

  // Walls (left, back, right), hatched, and the door line.
  const outline: Pt[] = [
    [-wall, 0],
    [-wall, D + wall],
    [W + wall, D + wall],
    [W + wall, 0],
    [W, 0],
    [W, D],
    [0, D],
    [0, 0],
  ];
  // The walls are one markup (D98), so they can be moved or restyled in Bluebeam like everything else.
  const wallItems: Item[] = [line('walls', outline, pen(INK, 1.5), true)];
  for (const r of [
    { x: -wall, y: 0, w: wall, h: D + wall },
    { x: 0, y: D, w: W, h: wall },
    { x: W, y: 0, w: wall, h: D + wall },
  ])
    for (const l of hatchLines(r, fs * 0.5, 1)) wallItems.push(line('hatch', l, pen('#5b6676', 0.7)));
  wallItems.push(
    line('walls', [
      [-wall, 0],
      [W + wall, 0],
    ], pen(INK, 1.5, [10, 5])),
    text('notes', W - fs * 0.3, -fs * 0.9, 'Door line (riser front)', fs * 0.65, { anchor: 'end' }),
  );
  markups.push({
    key: key('walls'),
    subject: 'Riser walls',
    label: 'Walls',
    contents: `Riser ${riser.id} walls: internal ${mm(W)} x ${mm(D)}, door line at the front${where ? `, ${where}` : ''}.`,
    layer: 'walls',
    colour: INK,
    shape: { type: 'poly', pts: outline },
    items: wallItems,
  });

  // Services.
  for (const p of shown) markups.push(serviceMarkup(p, input, fs, Y, R, key, where));

  // Slab openings at these levels (fire-stopped risers), on the recommended layout they were sized on.
  if (!squeezed) {
    const seen = new Set<string>();
    for (const o of res.openings.filter((x) => x.mode !== 'shaft' && (!cfg || x.levels.some((l) => cfg.levels.includes(l))))) {
      for (const { rect, serviceId } of o.rects) {
        const k = `${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.w)},${Math.round(rect.d)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const r = R(rect);
        const stroke = pen(OPENING_COLOUR, 1.4, [2, 4]);
        const levels = levelRange(o.levels, levelIds);
        markups.push({
          key: key(`opening/${o.levels[0] ?? ''}/${serviceId ?? 'all'}`),
          subject: 'Slab opening',
          label: serviceId ? `Opening ${serviceId}` : 'Opening',
          contents: `Slab opening ${mm(rect.w)} x ${mm(rect.d)} at ${levels}${o.mode === 'multi' ? ' (multi-service seal)' : serviceId ? ` for ${serviceId}` : ''}.`,
          layer: 'zone-opening',
          colour: OPENING_COLOUR,
          shape: { type: 'rect', ...r },
          dash: stroke.dash,
          items: [{ layer: 'zone-opening', shape: { type: 'rect', ...r }, stroke }],
        });
      }
    }
  }

  // Gap dimensions, coloured by result.
  const gapDims = visibleGapDims(results, shown, W, D, squeezed);
  const spots = labelSpots(gapDims, fs, (d) => mm(d.value));
  gapDims.forEach((d, i) => {
    const c = TIER_COLOUR[d.tier];
    const p = pen(c, 1.4);
    const t = fs * 0.35;
    const [x1, y1, x2, y2] = [d.x1, Y(d.y1), d.x2, Y(d.y2)];
    const horiz = y1 === y2;
    const result = results.find((r) => r.key === d.key);
    // Each gap is a Bluebeam length measurement (D98): stretch it and Bluebeam re-measures it.
    markups.push({
      key: key(`gap/${d.key}`),
      subject: `Gap - ${d.tier === 'green' ? 'meets recommended' : d.tier === 'amber' ? 'squeezed' : d.tier === 'red' ? 'below practical' : d.tier}`,
      label: mm(d.value),
      contents: `${mm(d.value)} mm: ${result?.title ?? d.key}${result?.recommended !== undefined ? ` (recommended ${mm(result.recommended)}${result.practical !== undefined && result.practical !== result.recommended ? `, practical ${mm(result.practical)}` : ''})` : ''}.`,
      layer: 'gaps',
      colour: c,
      kind: 'dimension',
      ends: [
        [x1, y1],
        [x2, y2],
      ],
      shape: { type: 'poly', pts: [[x1, y1], [x2, y2]] },
      items: [
        line('gaps', [
          [x1, y1],
          [x2, y2],
        ], p),
        ...(horiz
          ? [line('gaps', [[x1, y1 - t], [x1, y1 + t]], p), line('gaps', [[x2, y2 - t], [x2, y2 + t]], p)]
          : [line('gaps', [[x1 - t, y1], [x1 + t, y1]], p), line('gaps', [[x2 - t, y2], [x2 + t, y2]], p)]),
        text('gaps', spots[i]!.x, Y(spots[i]!.y), mm(d.value), fs * 0.6, { anchor: 'middle', middle: true, halo: true }, c),
      ],
    });
  });

  // Overall dimensions.
  const dimY = D + wall + fs * 1.2;
  const dimX = -wall - fs * 1.2;
  const dp = pen(INK, 1);
  const overall = (name: string, value: number, ends: [Pt, Pt], parts: Item[]): Markup => ({
    key: key(`size/${name}`),
    subject: 'Riser internal size',
    label: mm(value),
    contents: `Internal ${name} ${mm(value)} mm.`,
    layer: 'dims',
    colour: INK,
    kind: 'dimension',
    ends,
    shape: { type: 'poly', pts: ends },
    items: parts,
  });
  markups.push(
    overall('width', W, [[0, dimY], [W, dimY]], [
      line('dims', [[0, dimY], [W, dimY]], dp),
      line('dims', [[0, dimY - fs * 0.4], [0, dimY + fs * 0.4]], dp),
      line('dims', [[W, dimY - fs * 0.4], [W, dimY + fs * 0.4]], dp),
      text('dims', W / 2, dimY + fs * 0.4, mm(W), fs * 0.85, { anchor: 'middle', bold: true }),
    ]),
    overall('depth', D, [[dimX, 0], [dimX, D]], [
      line('dims', [[dimX, 0], [dimX, D]], dp),
      line('dims', [[dimX - fs * 0.4, 0], [dimX + fs * 0.4, 0]], dp),
      line('dims', [[dimX - fs * 0.4, D], [dimX + fs * 0.4, D]], dp),
      text('dims', dimX - fs * 0.4, D / 2, mm(D), fs * 0.85, { anchor: 'middle', bold: true, angle: 90 }),
    ]),
  );

  // Scale bar under the drawing.
  const steps = [100, 200, 250, 500, 1000, 2000, 5000]; // not-a-rule: scale bar lengths, display only
  const bar = steps.find((s) => s >= W / 4) ?? steps[steps.length - 1]!;
  const sy = -front - fs * 2.2;
  const bh = fs * 0.3;
  items.push(
    { layer: 'dims', shape: { type: 'rect', x: W - bar, y: sy - bh, w: bar / 2, h: bh }, stroke: dp, fill: { colour: INK, opacity: 1 } },
    { layer: 'dims', shape: { type: 'rect', x: W - bar / 2, y: sy - bh, w: bar / 2, h: bh }, stroke: dp },
    text('dims', W - bar, sy + fs * 0.25, '0', fs * 0.55),
    text('dims', W, sy + fs * 0.25, `${bar} mm`, fs * 0.55, { anchor: 'end' }),
  );

  const mode = squeezed ? 'squeezed to practical minimums' : res.mode === 'size' ? 'at recommended clearances' : 'existing riser';
  return {
    name: `${riser.id} plan${where ? `, ${where}` : ''}`,
    kind: 'plan',
    denom,
    title: [
      `${project.details.name}${project.details.number ? ` (${project.details.number})` : ''} - riser ${riser.id} ${riser.name}`,
      `Plan${where ? `, ${where}` : ''} - ${mode} - internal ${mm(W)} x ${mm(D)} mm`,
      `Rulebook ${project.rules.rulebook.name} ${project.rules.rulebook.version} - ${project.details.date}`,
    ],
    items,
    markups,
    legend: planLegend(res, shown, !squeezed && res.openings.some((o) => o.mode !== 'shaft'), !!input.spare?.length),
  };
}

function serviceMarkup(p: PlacedService, input: PlanDrawingInput, fs: number, Y: (y: number) => number, R: (r: PlanRect) => { x: number; y: number; w: number; h: number }, key: (k: string) => string, where: string): Markup {
  const e = p.envelope;
  const type = input.library.types.find((t) => t.id === e.facts.service.type);
  const colour = type?.colour ?? '#555555';
  const layer = DISCIPLINE_LAYER[type?.discipline ?? ''] ?? 'svc-pipework';
  const round = e.round;
  const items: Item[] = [];
  const shape = (r: PlanRect, stroke: Item['stroke'], fill?: Item['fill']): Item => {
    const m = R(r);
    if (round) return { layer, shape: { type: 'circle', cx: m.x + m.w / 2, cy: m.y + m.h / 2, r: m.w / 2 }, stroke, fill };
    if (e.oval) return { layer, shape: { type: 'poly', pts: stadium(m), closed: true }, stroke, fill };
    return { layer, shape: { type: 'rect', ...m }, stroke, fill };
  };
  const cy = Y(p.cy);
  if (e.form === 'vrf') {
    items.push({ layer, shape: { type: 'rect', ...R(p.outer) }, stroke: pen(colour, 1.2), fill: { colour, opacity: 0.08 } });
    for (const part of e.parts ?? []) {
      const off = partOffset(p.wall, part);
      const c = { cx: p.cx + off.dx, cy: Y(p.cy + off.dy) };
      items.push(
        { layer, shape: { type: 'circle', ...c, r: part.insulated / 2 }, stroke: pen(colour, 0.8), fill: { colour, opacity: 0.18 } },
        { layer, shape: { type: 'circle', ...c, r: part.od / 2 }, fill: { colour, opacity: 0.8 } },
      );
    }
  } else {
    const inner = p.insulated ?? p.body;
    const joints = Math.abs(p.outer.w - inner.w) > 0.5 || Math.abs(p.outer.d - inner.d) > 0.5;
    if (joints) items.push(shape(p.outer, pen('#5b6676', 1, [3, 3])));
    if (p.insulated) items.push(shape(p.insulated, pen(colour, 1), { colour, opacity: 0.18 }));
    const opacity = e.form === 'pipe' ? 0.75 : e.form === 'busbar' || e.form === 'panel' ? 0.5 : e.form === 'duct' ? 0.3 : 0.15;
    items.push(shape(p.body, pen(colour, 1.5), { colour, opacity }));
  }
  const b = R(p.body);
  if (e.form === 'duct' && !round && !e.oval) {
    const cross = pen(colour, 0.8);
    items.push(
      { layer, shape: { type: 'poly', pts: [[b.x, b.y + b.h], [b.x + b.w, b.y]], closed: false }, stroke: cross },
      { layer, shape: { type: 'poly', pts: [[b.x + b.w, b.y + b.h], [b.x, b.y]], closed: false }, stroke: cross },
    );
  }
  if (e.form === 'duct' && e.facts.damper) {
    // Fire damper tag in the duct's back right corner.
    const top = b.y + b.h;
    items.push(
      { layer, shape: { type: 'rect', x: b.x + b.w - fs * 1.6, y: top - fs * 1.1, w: fs * 1.4, h: fs * 0.9 }, stroke: pen('#e08a00', 1), fill: { colour: '#fff3e0', opacity: 1 } },
      { layer, shape: { type: 'text', x: b.x + b.w - fs * 0.9, y: top - fs * 0.85, text: 'FD', height: fs * 0.55, anchor: 'middle', bold: true }, fill: { colour: '#8a4b00', opacity: 1 } },
    );
  }
  if (e.form === 'panel' && e.facts.doorLeaf) {
    // Board door swing in front of the board (ELE-06), on the side it faces.
    const leaf = e.facts.doorLeaf;
    const swing = pen(colour, 1, [4, 3]);
    const [hx, hy, a0, a1] = p.wall === 'left' ? [b.x + b.w, b.y, 0, 90] : p.wall === 'right' ? [b.x, b.y + b.h, 180, 270] : [b.x, b.y, 270, 360];
    const rad = (a0 * Math.PI) / 180;
    items.push(
      { layer, shape: { type: 'poly', pts: [[hx, hy], [hx + leaf * Math.cos(rad), hy + leaf * Math.sin(rad)]], closed: false }, stroke: swing },
      { layer, shape: { type: 'arc', cx: hx, cy: hy, r: leaf, start: a0, end: a1 }, stroke: swing },
    );
  }
  // Label inside when it fits, else beside (side walls) or turned and hung below (tight pipework).
  const size = placedSizeText(p);
  const ink = { colour: INK, opacity: 1 };
  const fits = p.outer.w >= Math.max(p.id.length, size.length) * fs * 0.5;
  if (fits) {
    items.push(
      { layer, shape: { type: 'text', x: p.cx, y: cy + fs * 0.1, text: p.id, height: fs * 0.8, anchor: 'middle', bold: true, halo: true }, fill: ink },
      { layer, shape: { type: 'text', x: p.cx, y: cy - fs * 0.8, text: size, height: fs * 0.65, anchor: 'middle', halo: true }, fill: { colour: '#41505f', opacity: 1 } },
    );
  } else if (p.wall !== 'back') {
    const left = p.wall === 'left';
    const o = R(p.outer);
    items.push({ layer, shape: { type: 'text', x: left ? o.x + o.w + fs * 0.3 : o.x - fs * 0.3, y: cy, text: `${p.id} ${size}`, height: fs * 0.6, anchor: left ? 'start' : 'end', middle: true, halo: true }, fill: ink });
  } else {
    const o = R(p.outer);
    items.push({ layer, shape: { type: 'text', x: p.cx - fs * 0.25, y: o.y - fs * 0.3, text: `${p.id} ${size}`, height: fs * 0.6, anchor: 'start', angle: -90, halo: true }, fill: ink });
  }
  const outer = R(p.outer);
  const overall = `${mm(e.outer.w)}${round ? ' dia' : ` x ${mm(e.outer.d)}`}`;
  const levels = levelRange(p.levels, input.project.levels.map((l) => l.id));
  const facts = [
    `${p.id} - ${type?.name ?? e.facts.service.type}, ${size}`,
    `overall ${overall} mm${e.facts.insulation ? ` (insulation ${mm(e.facts.insulation)} mm)` : ''}`,
    levels ? `levels ${levels}` : '',
    p.wall === 'back' ? '' : `on the ${p.wall}-hand wall`,
    p.locked ? 'locked where placed' : '',
    input.res.sized[p.id] ? `sized from ${e.facts.service.airflow ? `${e.facts.service.airflow} m3/s` : `${e.facts.service.flow} l/s`}` : '',
    e.facts.service.notes ?? '',
  ].filter(Boolean);
  return {
    key: key(p.id),
    subject: type?.name ?? e.facts.service.type,
    label: p.id,
    contents: `${facts.join('; ')}.`,
    layer,
    colour,
    shape: round ? { type: 'circle', cx: outer.x + outer.w / 2, cy: outer.y + outer.h / 2, r: outer.w / 2 } : { type: 'rect', ...outer },
    items,
  };
}

function planLegend(res: RiserResult, shown: PlacedService[], openings: boolean, spare: boolean): LegendEntry[] {
  const out: LegendEntry[] = [
    { label: 'Meets recommended', stroke: pen(TIER_COLOUR.green, 3), line: true },
    { label: 'Squeezed (practical)', stroke: pen(TIER_COLOUR.amber, 3), line: true },
    { label: 'Below practical', stroke: pen(TIER_COLOUR.red, 3), line: true },
    { label: 'Needs a value', stroke: pen(TIER_COLOUR['needs-value'], 3), line: true },
    { label: 'Insulation', stroke: pen('#2e7dd1', 1), fill: { colour: '#2e7dd1', opacity: 0.18 } },
    { label: 'Joints / flanges', stroke: pen('#5b6676', 1, [3, 3]) },
  ];
  if (res.futureZone || res.practicalFutureZone) out.push({ label: 'Future allowance', stroke: pen('#9aa5b1', 1), hatch: true });
  if (res.frontZone) out.push({ label: 'Front access zone', stroke: pen(TIER_COLOUR.info, 1.2, [6, 4]), fill: { colour: '#eef5ff', opacity: 1 } });
  if (res.walkInZone && shown.length) out.push({ label: 'Walk-in working space', stroke: pen(TIER_COLOUR.info, 1.2, [6, 4]), fill: { colour: '#f1f8e9', opacity: 1 } });
  if (openings) out.push({ label: 'Slab opening', stroke: pen(OPENING_COLOUR, 1.4, [2, 4]) });
  if (spare) out.push({ label: 'Spare capacity (layer off)', stroke: pen('#546e7a', 1.2, [5, 3]) });
  if (shown.some((p) => p.envelope.facts.damper)) out.push({ label: 'FD  fire damper', stroke: pen('#e08a00', 1), fill: { colour: '#fff3e0', opacity: 1 } });
  return out;
}
