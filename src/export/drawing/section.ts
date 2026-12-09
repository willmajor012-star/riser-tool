/**
 * Section drawing for the exports (SPEC 9): the same content as the screen
 * section (src/ui/section.ts), in model mm with y up (y is the elevation).
 * A window of levels can be drawn on its own, so a tall riser can run over
 * several sheets at a readable scale; services and slabs carry on past the
 * window's edges.
 */
import { equipmentBand, levelGeometry, type LevelGeom } from '../../engine/levels.ts';
import type { PlacedService, Rect, RiserResult, SectionZone, ServiceLibrary } from '../../engine/types.ts';
import { placedSizeText } from '../../project/describe.ts';
import type { Project, Riser, ServiceWall } from '../../project/schema.ts';
import { hatchLines, INK, OPENING_COLOUR, pen, TIER_COLOUR, type Drawing, type Item, type LayerId, type LegendEntry, type Markup, type Pt } from './model.ts';
import { DISCIPLINE_LAYER } from './plan.ts';
import { branchItems, drawn, fittingsText, highBranchOffsets } from './branches.ts';

/** Paper text unit for sections, mm. */
export const SECTION_TEXT = 3; // not-a-rule: drawing style, paper mm

const mm = (n: number) => String(Math.round(n));

const ZONE_FILL: Record<SectionZone['kind'], string> = {
  damper: '#fff3e0',
  valves: '#e3f2fd',
  'branch-kit': '#e8f5e9',
  'tap-off': '#f3e5f5',
  'end-zone': '#fafafa',
  'access-panel': '#ffffff',
};

export const ZONE_SUBJECT: Record<SectionZone['kind'], string> = {
  damper: 'Fire damper zone',
  valves: 'Valve set zone',
  'branch-kit': 'Branch kit zone',
  'tap-off': 'Tap-off / controls zone',
  'end-zone': 'End zone',
  'access-panel': 'Access panel',
};

const ZONE_LAYER: Record<SectionZone['kind'], LayerId> = {
  damper: 'zone-damper',
  valves: 'zone-valves',
  'branch-kit': 'zone-branch-kit',
  'tap-off': 'zone-tap-off',
  'end-zone': 'zone-end-zone',
  'access-panel': 'zone-access-panel',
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

/** Along the drawing: x for the back wall; along y for a side wall (see src/ui/section.ts). */
function spanOf(look: ServiceWall, depth: number): (r: Rect) => [number, number] {
  if (look === 'left') return (r) => [depth - (r.y + r.d), depth - r.y];
  if (look === 'right') return (r) => [r.y, r.y + r.d];
  return (r) => [r.x, r.x + r.w];
}

/** The riser's levels, bottom up. */
export function riserLevelGeoms(project: Project, riser: Riser): LevelGeom[] {
  const geo = levelGeometry(project);
  const ids = riser.levels?.length ? riser.levels : project.levels.map((l) => l.id);
  return ids
    .map((id) => geo.get(id))
    .filter((g): g is LevelGeom => !!g)
    .sort((a, b) => a.ffl - b.ffl);
}

export interface SectionDrawingInput {
  project: Project;
  riser: Riser;
  res: RiserResult;
  library: ServiceLibrary;
  denom: number;
  look?: ServiceWall;
  /** Levels to draw (a run of the riser's levels); all of them if not given. */
  window?: string[];
  /** "sheet 1 of 3" for the title. */
  part?: string;
}

export function sectionDrawing(input: SectionDrawingInput): Drawing {
  const { project, riser, res, library, denom } = input;
  const look = input.look ?? 'back';
  const allLevels = riserLevelGeoms(project, riser);
  const levels = input.window ? allLevels.filter((l) => input.window!.includes(l.id)) : allLevels;
  const side = look !== 'back';
  const W = side ? res.depth : res.width;
  const span = spanOf(look, res.depth);
  const sx = (r: Rect) => span(r)[0];
  const sw = (r: Rect) => span(r)[1] - span(r)[0];
  const mid = (p: PlacedService) => (span(p.outer)[0] + span(p.outer)[1]) / 2;
  const fs = SECTION_TEXT * denom;
  const wall = fs * 1.2;
  const labelW = fs * 9;
  const stub = wall * 3;
  const topLabels = fs * 8;
  const items: Item[] = [];
  const markups: Markup[] = [];
  const text = (layer: LayerId, x: number, y: number, t: string, size: number, o: Partial<Extract<Item['shape'], { type: 'text' }>> = {}, colour = INK): Item => ({
    layer,
    shape: { type: 'text', x, y, text: t, height: size, anchor: 'start', ...o },
    fill: { colour, opacity: 1 },
  });
  const line = (layer: LayerId, pts: Pt[], p: Item['stroke']): Item => ({ layer, shape: { type: 'poly', pts, closed: false }, stroke: p });
  const tag = `${riser.id}/section-${look}${input.window ? `@${levels[0]?.id ?? ''}` : ''}`;
  const first = levels[0];
  const last = levels[levels.length - 1];
  const title = (what: string) => [
    `${project.details.name}${project.details.number ? ` (${project.details.number})` : ''} - riser ${riser.id} ${riser.name}`,
    what,
    `Rulebook ${project.rules.rulebook.name} ${project.rules.rulebook.version} - ${project.details.date}`,
  ];
  if (!first || !last) {
    return { name: `${riser.id} section`, kind: 'section', denom, title: title('Section - add levels on the Project screen to draw it'), items: [text('notes', 0, 0, 'Add levels on the Project screen to draw the section.', fs)], markups, legend: [] };
  }
  const below = allLevels[allLevels.indexOf(first) - 1];
  const above = allLevels[allLevels.indexOf(last) + 1];
  const zBottom = first.ffl - first.slab;
  const zTop = last.ffl + last.floorToFloor;

  // Riser walls, full height of the window, hatched.
  for (const r of [
    { x: -wall, y: zBottom, w: wall, h: zTop - zBottom },
    { x: W, y: zBottom, w: wall, h: zTop - zBottom },
  ]) {
    items.push({ layer: 'walls', shape: { type: 'rect', ...r }, stroke: pen(INK, 1) });
    for (const l of hatchLines(r, fs * 0.5, 1)) items.push(line('hatch', l, pen('#5b6676', 0.7)));
  }

  // Services as columns from the floor of their first level to the soffit of their last, carried on past the window's edges.
  const cut = res.width / 2;
  const services = res.services
    .filter((p) => (look === 'left' ? p.cx <= cut : look === 'right' ? p.cx > cut : true))
    .sort((a, b) => (look === 'left' ? a.cx - b.cx : look === 'right' ? b.cx - a.cx : a.cy - b.cy));
  for (const p of services) {
    const on = levels.filter((l) => p.levels.includes(l.id));
    const lo = on[0];
    const hi = on[on.length - 1];
    if (!lo || !hi) continue;
    const bottom = below && lo === first && p.levels.includes(below.id) ? zBottom : lo.ffl;
    const top = above && hi === last && p.levels.includes(above.id) ? zTop : hi.ffl + hi.clear;
    const type = library.types.find((t) => t.id === p.envelope.facts.service.type);
    const colour = type?.colour ?? '#555555';
    const layer = DISCIPLINE_LAYER[type?.discipline ?? ''] ?? 'svc-pipework';
    // Branch legs (D99) are drawn with their branch, below.
    if (p.envelope.facts.service.leg) continue;
    if (p.envelope.facts.atLevel) {
      // In-riser equipment: a box on each floor it is on (D76), one markup each.
      for (const l of on) {
        const b = equipmentBand(p.envelope.facts.service, l);
        const box = { x: sx(p.outer), y: b.bottom, w: sw(p.outer), h: b.top - b.bottom };
        markups.push({
          key: `${tag}/${p.id}@${l.id}`,
          subject: type?.name ?? p.envelope.facts.service.type,
          label: p.id,
          contents: `${p.id} - ${type?.name ?? p.envelope.facts.service.type}, ${placedSizeText(p)}; on ${l.id}.`,
          layer,
          colour,
          shape: { type: 'rect', ...box },
          items: [
            { layer, shape: { type: 'rect', ...box }, stroke: pen(colour, 1.2), fill: { colour, opacity: 0.35 } },
            text(layer, mid(p) + fs * 0.2, b.bottom + fs * 0.3, p.id, fs * 0.5, { angle: 90, bold: true }),
          ],
        });
      }
      continue;
    }
    const body = { x: sx(p.body), y: bottom, w: sw(p.body), h: top - bottom };
    const its: Item[] = [];
    if (Math.abs(sw(p.outer) - sw(p.body)) > 0.5) its.push({ layer, shape: { type: 'rect', x: sx(p.outer), y: bottom, w: sw(p.outer), h: top - bottom }, stroke: pen('#5b6676', 1, [3, 3]) });
    its.push({ layer, shape: { type: 'rect', ...body }, stroke: pen(colour, 1.2), fill: { colour, opacity: p.envelope.form === 'pipe' ? 0.55 : 0.25 } });
    its.push(text(layer, mid(p) + fs * 0.25, zTop + fs * 0.4, p.id, fs * 0.6, { angle: 90, bold: true }));
    const span2 = levels.filter((l) => p.levels.includes(l.id));
    markups.push({
      key: `${tag}/${p.id}`,
      subject: type?.name ?? p.envelope.facts.service.type,
      label: p.id,
      contents: `${p.id} - ${type?.name ?? p.envelope.facts.service.type}, ${placedSizeText(p)}; ${p.levels[0]} to ${p.levels[p.levels.length - 1]}${span2.length < p.levels.length ? ` (${span2[0]!.id} to ${span2[span2.length - 1]!.id} on this sheet)` : ''}.`,
      layer,
      colour,
      shape: { type: 'rect', ...body },
      items: its,
    });
  }

  // Slabs, with the openings cut out, and the ceiling void line on each level.
  const openingAt = new Map<string, [number, number][]>();
  for (const o of res.openings) for (const lv of o.levels) openingAt.set(lv, o.rects.map((r) => span(r.rect)));
  const slabs = levels.map((l) => ({ id: l.id, top: l.ffl, depth: l.slab }));
  // The slab over the window: the next level's floor if the riser carries on, else the slab above the top level.
  slabs.push({ id: above?.id ?? '', top: zTop, depth: above ? above.slab : last.slabAbove });
  for (const s of slabs) {
    const holes = openingAt.get(s.id) ?? [];
    for (const [a, b] of solidSegments(-stub, W + stub, holes)) items.push({ layer: 'walls', shape: { type: 'rect', x: a, y: s.top - s.depth, w: b - a, h: s.depth }, stroke: pen(INK, 1), fill: { colour: '#c9ced6', opacity: 1 } });
    holes.forEach(([a, b], i) => {
      const stroke = pen(OPENING_COLOUR, 1.2, [4, 3]);
      const r = { x: a, y: s.top - s.depth, w: b - a, h: s.depth };
      markups.push({
        key: `${tag}/opening/${s.id}/${i + 1}`,
        subject: 'Slab opening',
        label: 'Opening',
        contents: `Slab opening at ${s.id}: ${mm(b - a)} wide on this section.`,
        layer: 'zone-opening',
        colour: OPENING_COLOUR,
        shape: { type: 'rect', ...r },
        dash: stroke.dash,
        items: [{ layer: 'zone-opening', shape: { type: 'rect', ...r }, stroke }],
      });
    });
  }
  for (const l of levels) {
    if (l.ceilingVoid) {
      const z = l.ffl + l.clear - l.ceilingVoid;
      items.push(line('levels', [[-stub, z], [W + stub, z]], pen('#8d99a6', 1, [8, 4])));
    }
    const tx = -stub - fs * 0.4;
    items.push(
      line('levels', [[-stub - labelW * 0.9, l.ffl], [-stub, l.ffl]], pen(INK, 1)),
      text('levels', tx, l.ffl + fs * 0.3, l.id, fs * 0.75, { anchor: 'end', bold: true }),
      text('levels', tx, l.ffl - fs * 0.9, `FFL ${l.ffl >= 0 ? '+' : ''}${mm(l.ffl)}`, fs * 0.55, { anchor: 'end' }, '#41505f'),
    );
  }
  if (above) items.push(text('notes', -stub - fs * 0.4, zTop + fs * 0.3, `continues above (${above.id})`, fs * 0.5, { anchor: 'end' }, '#5b6676'));
  if (below) items.push(text('notes', -stub - fs * 0.4, zBottom - fs * 0.9, `continues below (${below.id})`, fs * 0.5, { anchor: 'end' }, '#5b6676'));

  // Vertical zones: dampers, valve sets, branch kits, tap-offs, end zones, access panels.
  const byId = new Map(services.map((p) => [p.id, p]));
  const geo = new Map(levels.map((l) => [l.id, l]));
  for (const z of res.zones) {
    const p = byId.get(z.serviceId);
    if (!p) continue;
    for (const lv of z.levels) {
      const l = geo.get(lv);
      if (!l) continue;
      const layer = ZONE_LAYER[z.kind];
      const stroke = pen(TIER_COLOUR[z.tier], 1.2, z.kind === 'end-zone' ? [4, 3] : undefined);
      const its: Item[] = [];
      let shape: Markup['shape'];
      if (z.kind === 'access-panel') {
        const zc = l.ffl + l.clear / 2;
        const h = fs * 1.2;
        const r = { x: sx(p.body) + sw(p.body) * 0.15, y: zc - h / 2, w: sw(p.body) * 0.7, h };
        shape = { type: 'rect', ...r };
        its.push({ layer, shape: { type: 'rect', ...r }, stroke: pen(TIER_COLOUR[z.tier], 1), fill: { colour: '#ffffff', opacity: 1 } }, text(layer, mid(p), zc - fs * 0.2, 'AP', fs * 0.5, { anchor: 'middle' }));
      } else {
        const b = l.ffl + z.bottom;
        const t = l.ffl + z.top;
        const r = { x: sx(p.outer), y: b, w: sw(p.outer), h: Math.max(0, t - b) };
        shape = { type: 'rect', ...r };
        its.push({ layer, shape: { type: 'rect', ...r }, stroke, fill: { colour: ZONE_FILL[z.kind], opacity: 0.9 } });
        if (z.kind === 'end-zone') for (const h of hatchLines(r, fs * 0.6, -1)) its.push(line(layer, h, pen('#9aa5b1', 0.5)));
        if (z.kind === 'damper') its.push(line(layer, [[sx(p.body), t], [sx(p.body) + sw(p.body), b]], pen(TIER_COLOUR[z.tier], 1)));
        if (sw(p.outer) > z.label.length * fs * 0.3) its.push(text(layer, mid(p), (b + t) / 2 - fs * 0.2, z.label, fs * 0.5, { anchor: 'middle' }));
      }
      markups.push({
        key: `${tag}/${z.kind}/${p.id}/${lv}`,
        subject: ZONE_SUBJECT[z.kind],
        label: p.id,
        contents: `${p.id} at ${lv}: ${z.label}${z.tier === 'info' ? '' : ` (${z.tier === 'needs-value' ? 'needs a value' : z.tier})`}.`,
        layer,
        colour: stroke.colour,
        shape,
        dash: stroke.dash,
        items: its,
      });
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
    const colour = type?.colour ?? '#555555';
    const layer = DISCIPLINE_LAYER[type?.discipline ?? ''] ?? 'svc-pipework';
    for (const lv of d.levels) {
      const l = geo.get(lv);
      if (!l) continue;
      if (!offsets.has(lv)) offsets.set(lv, highBranchOffsets(res.branches, lv, byId, span, W, fs));
      const got = branchItems(d, l, main, leg, { span, W, fs, layer, colour }, offsets.get(lv)!.get(d));
      if (!got) continue;
      const what = fittingsText(d);
      markups.push({
        key: `${tag}/branch/${d.main}/${lv}`,
        subject: d.route === 'low' ? 'Branch leg (teed off low)' : 'Branch (teed off high)',
        label: d.leg ?? d.main,
        contents: `${d.main} branch at ${lv}: ${d.size || 'size not given'}${what ? `, ${what}` : ''}, ${d.route === 'low' ? `teed off low beside the main, set in the vertical leg ${d.leg}` : 'teed off at high level, set in the horizontal'}.`,
        layer,
        colour,
        shape: { type: 'rect', ...got.box },
        items: got.items,
      });
    }
  }

  // Overall width above the drawing.
  const dimY = zTop + topLabels - fs * 0.6;
  const dp = pen(INK, 1);
  items.push(
    line('dims', [[0, dimY], [W, dimY]], dp),
    line('dims', [[0, dimY - fs * 0.4], [0, dimY + fs * 0.4]], dp),
    line('dims', [[W, dimY - fs * 0.4], [W, dimY + fs * 0.4]], dp),
    text('dims', W / 2, dimY + fs * 0.4, `${mm(W)} internal${side ? ' depth' : ''}`, fs * 0.8, { anchor: 'middle', bold: true }),
  );
  if (side) {
    const [l, r] = look === 'left' ? ['Door', 'Back wall'] : ['Back wall', 'Door'];
    items.push(text('dims', 0, dimY - fs * 1.2, l, fs * 0.6, {}, '#5b6676'), text('dims', W, dimY - fs * 1.2, r, fs * 0.6, { anchor: 'end' }, '#5b6676'));
  }

  const range = `${first.id} to ${last.id}`;
  const what = `Section looking at the ${look} wall${side ? ' (services on that side of the walkway)' : ''}, ${range}${input.part ? ` (${input.part})` : ''} - ${riser.fireStrategy === 'protected-shaft' ? 'protected shaft' : 'fire-stopped at every floor'}`;
  return {
    name: `${riser.id} section, ${look} wall${input.window ? `, ${range}` : ''}`,
    kind: 'section',
    denom,
    title: title(what),
    items,
    markups,
    legend: sectionLegend(res, services),
  };
}

function sectionLegend(res: RiserResult, services: PlacedService[]): LegendEntry[] {
  const kinds = new Set(res.zones.filter((z) => services.some((p) => p.id === z.serviceId)).map((z) => z.kind));
  const out: LegendEntry[] = [{ label: 'Slab', stroke: pen(INK, 1), fill: { colour: '#c9ced6', opacity: 1 } }];
  if (res.openings.length) out.push({ label: 'Slab opening', stroke: pen(OPENING_COLOUR, 1.2, [4, 3]) });
  out.push({ label: 'Ceiling void', stroke: pen('#8d99a6', 1, [8, 4]), line: true });
  for (const k of ['damper', 'valves', 'branch-kit', 'tap-off', 'end-zone', 'access-panel'] as const) {
    if (!kinds.has(k)) continue;
    out.push({ label: ZONE_SUBJECT[k], stroke: pen(TIER_COLOUR.info, 1.2, k === 'end-zone' ? [4, 3] : undefined), fill: { colour: ZONE_FILL[k], opacity: 1 }, hatch: k === 'end-zone' });
  }
  out.push({ label: 'Zone outline: RAG result', stroke: pen(TIER_COLOUR.amber, 3), line: true });
  return out;
}
