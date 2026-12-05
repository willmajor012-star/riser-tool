/**
 * Sheets for the drawing exports: A3 pages, a standard scale chosen to fit,
 * the title block (project, riser, drawing, scale, rulebook, date, design-aid
 * note) and the legend. Built as display-list items in paper mm (y up, origin
 * at the block's bottom left) so the PDF and the DXF draw the same thing.
 */
import type { LevelPlan, RiserResult, ServiceLibrary } from '../../engine/types.ts';
import type { Project, Riser, ServiceWall } from '../../project/schema.ts';
import { DESIGN_AID_NOTE } from '../../ui/constants.ts';
import { bounds, hatchLines, INK, LAYERS, pen, type Drawing, type Item, type LegendEntry, type Pt } from './model.ts';
import { planDrawing } from './plan.ts';
import { riserLevelGeoms, sectionDrawing } from './section.ts';

/** A3, the usual size for riser drawings; paper mm. */
export const PAPER = { name: 'A3', long: 420, short: 297 }; // not-a-rule: sheet size
export const MARGIN = 10; // not-a-rule: sheet layout, paper mm
export const TITLE_H = 30; // not-a-rule: sheet layout, paper mm
export const LEGEND_W = 58; // not-a-rule: sheet layout, paper mm
const GAP = 4; // not-a-rule: sheet layout, paper mm
/** Standard scales, 1:n. */
export const SCALES = [5, 10, 20, 25, 50, 100, 200, 500, 1000]; // not-a-rule: drawing scales
/** Sections are not drawn smaller than this unless the riser is too wide: tall risers run over more sheets instead. */
const SECTION_MAX_DENOM = 50; // not-a-rule: drawing scale for legibility

export type Orientation = 'landscape' | 'portrait';

export function pageSize(o: Orientation): { w: number; h: number } {
  return o === 'landscape' ? { w: PAPER.long, h: PAPER.short } : { w: PAPER.short, h: PAPER.long };
}

/** Where the drawing goes on the sheet (paper mm, y up). */
export function drawingArea(o: Orientation): { x: number; y: number; w: number; h: number } {
  const p = pageSize(o);
  return { x: MARGIN, y: MARGIN + TITLE_H + GAP, w: p.w - 2 * MARGIN - LEGEND_W - GAP, h: p.h - 2 * MARGIN - TITLE_H - GAP };
}

/** Paper size of a drawing at its scale, with a little air round it. */
function paperSize(d: Drawing): { w: number; h: number } {
  const b = bounds([...d.items, ...d.markups.flatMap((m) => m.items)]);
  const air = 4; // not-a-rule: sheet layout, paper mm
  return { w: (b.x1 - b.x0) / d.denom + air, h: (b.y1 - b.y0) / d.denom + air };
}

function fits(d: Drawing, o: Orientation): boolean {
  const s = paperSize(d);
  const a = drawingArea(o);
  return s.w <= a.w && s.h <= a.h;
}

export interface Sheet {
  drawing: Drawing;
  orientation: Orientation;
}

/** The largest standard scale the drawing fits at, landscape first. */
function fitScale(build: (denom: number) => Drawing, scales = SCALES): Sheet {
  let last: Sheet | null = null;
  for (const denom of scales) {
    const d = build(denom);
    if (fits(d, 'landscape')) return { drawing: d, orientation: 'landscape' };
    if (fits(d, 'portrait')) return { drawing: d, orientation: 'portrait' };
    last = { drawing: d, orientation: 'landscape' };
  }
  return last!;
}

export interface RiserSheetsInput {
  project: Project;
  riser: Riser;
  res: RiserResult;
  library: ServiceLibrary;
}

/** One plan per floor configuration (SPEC 9), at the recommended clearances (or as existing). */
export function planSheets({ project, riser, res, library }: RiserSheetsInput): Sheet[] {
  const configs: (LevelPlan | undefined)[] = res.configurations.length ? res.configurations : [undefined];
  return configs.map((cfg) => {
    const results = res.results.filter((x) => !cfg || !x.levels.length || x.levels.some((l) => cfg.levels.includes(l)));
    const here = res.spare.filter((x) => !x.whole && cfg && x.levels.some((l) => cfg.levels.includes(l)));
    const spare = [...here, ...res.spare.filter((x) => x.whole && !here.some((h) => h.probe === x.probe))].filter((x) => x.size);
    return fitScale((denom) => planDrawing({ project, riser, res, cfg, results, library, denom, spare }));
  });
}

/**
 * Sections (SPEC 9): looking at the back wall, and at each side wall when
 * services are on them. A riser too tall to read on one sheet runs over
 * several, a run of whole levels on each.
 */
export function sectionSheets({ project, riser, res, library }: RiserSheetsInput): Sheet[] {
  const looks: ServiceWall[] = res.services.some((p) => p.wall !== 'back') ? ['back', 'left', 'right'] : ['back'];
  const levels = riserLevelGeoms(project, riser).map((l) => l.id);
  const out: Sheet[] = [];
  for (const look of looks) {
    const build = (denom: number, window?: string[], part?: string) => sectionDrawing({ project, riser, res, library, denom, look, window, part });
    // Whole height on one sheet at a readable scale?
    const readable = SCALES.filter((s) => s <= SECTION_MAX_DENOM);
    const whole = readable.map((s) => build(s)).find((d) => fits(d, 'portrait') || fits(d, 'landscape'));
    if (whole || levels.length <= 1) {
      const d = whole ?? fitScale((s) => build(s)).drawing;
      out.push({ drawing: d, orientation: fits(d, 'portrait') || !fits(d, 'landscape') ? 'portrait' : 'landscape' });
      continue;
    }
    // Run over several sheets at the largest scale that takes the width and at least one level: portrait, else landscape.
    const fit = SCALES.filter((x) => x >= SECTION_MAX_DENOM)
      .flatMap((x) => (['portrait', 'landscape'] as const).map((o) => ({ denom: x, o })))
      .find(({ denom, o }) => fits(build(denom, [levels[0]!]), o)) ?? { denom: SCALES[SCALES.length - 1]!, o: 'portrait' as const };
    const windows: string[][] = [];
    let run: string[] = [];
    for (const id of levels) {
      const next = [...run, id];
      if (run.length && !fits(build(fit.denom, next), fit.o)) {
        windows.push(run);
        run = [id];
      } else run = next;
    }
    if (run.length) windows.push(run);
    windows.forEach((w, i) => out.push({ drawing: build(fit.denom, w, `sheet ${i + 1} of ${windows.length}`), orientation: fit.o }));
  }
  return out;
}

/** Where the drawing's model origin goes on the sheet so the drawing sits centred in its area (paper mm). */
export function placeOnSheet(sheet: Sheet): { ox: number; oy: number } {
  const d = sheet.drawing;
  const b = bounds([...d.items, ...d.markups.flatMap((m) => m.items)]);
  const a = drawingArea(sheet.orientation);
  const cx = (b.x0 + b.x1) / 2 / d.denom;
  const cy = (b.y0 + b.y1) / 2 / d.denom;
  return { ox: a.x + a.w / 2 - cx, oy: a.y + a.h / 2 - cy };
}

export interface TitleInfo {
  /** Up to three lines: project and riser, drawing, rulebook and date. */
  lines: string[];
  scale: string;
  sheet: string;
  tool: string;
}

const ink = (colour = INK) => ({ colour, opacity: 1 });

function t(x: number, y: number, text: string, height: number, o: { bold?: boolean; colour?: string; anchor?: 'start' | 'middle' | 'end' } = {}): Item {
  return { layer: 'sheet', shape: { type: 'text', x, y, text, height, anchor: o.anchor ?? 'start', bold: o.bold }, fill: ink(o.colour) };
}

/** Title block, `w` wide and TITLE_H high, origin at its bottom left. */
export function titleBlock(info: TitleInfo, w: number): Item[] {
  const h = TITLE_H;
  const fieldsW = 120; // not-a-rule: sheet layout, paper mm
  const noteH = 8; // not-a-rule: sheet layout, paper mm
  const fx = w - fieldsW;
  const line = (pts: Pt[]): Item => ({ layer: 'sheet', shape: { type: 'poly', pts, closed: false }, stroke: pen(INK, 1) });
  const items: Item[] = [
    { layer: 'sheet', shape: { type: 'rect', x: 0, y: 0, w, h }, stroke: pen(INK, 1.5), fill: { colour: '#ffffff', opacity: 1 } },
    line([[0, noteH], [w, noteH]]),
    line([[fx, noteH], [fx, h]]),
    line([[fx + fieldsW / 2, noteH], [fx + fieldsW / 2, h]]),
    line([[fx, (noteH + h) / 2], [w, (noteH + h) / 2]]),
    t(3, 2.7, DESIGN_AID_NOTE, 3, { bold: true, colour: '#b26a00' }),
  ];
  const [a, b, c] = info.lines;
  if (a) items.push(t(3, h - 6.5, a, 3.5, { bold: true }));
  if (b) items.push(t(3, h - 12, b, 2.8));
  if (c) items.push(t(3, h - 17, c, 2.5, { colour: '#41505f' }));
  const cellH = (h - noteH) / 2;
  const field = (col: number, row: number, label: string, value: string) => {
    const x = fx + col * (fieldsW / 2) + 2.5;
    const y = h - row * cellH;
    items.push(t(x, y - 3.5, label, 2, { colour: '#5b6676' }), t(x, y - 8.5, value, 3, { bold: true }));
  };
  field(0, 0, 'Scale', info.scale);
  field(1, 0, 'Sheet', info.sheet);
  field(0, 1, 'Units', 'mm');
  field(1, 1, 'Produced by', info.tool);
  return items;
}

/** Legend, LEGEND_W wide, hanging down from its top left at (0, 0); returns the items and its height. */
export function legendBlock(entries: LegendEntry[], services: { label: string; colour: string }[]): { items: Item[]; h: number } {
  const items: Item[] = [];
  const row = 5.5; // not-a-rule: sheet layout, paper mm
  let y = -6;
  items.push(t(0, y, 'Legend', 3.2, { bold: true }));
  y -= 3;
  const swatch = (e: LegendEntry, yTop: number) => {
    const r = { x: 0, y: yTop - 3.5, w: 9, h: 3.5 };
    if (e.line) items.push({ layer: 'sheet', shape: { type: 'poly', pts: [[0, yTop - 1.75], [9, yTop - 1.75]], closed: false }, stroke: e.stroke });
    else {
      items.push({ layer: 'sheet', shape: { type: 'rect', ...r }, stroke: e.stroke, fill: e.fill });
      if (e.hatch) for (const l of hatchLines(r, 1, 1)) items.push({ layer: 'sheet', shape: { type: 'poly', pts: l, closed: false }, stroke: pen('#9aa5b1', 0.6) });
    }
  };
  for (const e of entries) {
    y -= row;
    swatch(e, y + 4.2);
    items.push(t(11.5, y + 1.3, e.label, 2.4));
  }
  if (services.length) {
    y -= row + 1;
    items.push(t(0, y + 1.3, 'Services', 3, { bold: true }));
    for (const s of services) {
      y -= row;
      swatch({ label: s.label, stroke: pen(s.colour, 1.5), fill: { colour: s.colour, opacity: 0.3 } }, y + 4.2);
      items.push(t(11.5, y + 1.3, s.label.length > 30 ? `${s.label.slice(0, 29)}...` : s.label, 2.4));
    }
  }
  return { items, h: -y + 2 };
}

/** Service types shown on a drawing, for the legend. */
export function servicesShown(d: Drawing): { label: string; colour: string }[] {
  const seen = new Map<string, string>();
  for (const m of d.markups) if (m.layer.startsWith('svc-') && !seen.has(m.subject)) seen.set(m.subject, m.colour);
  return [...seen].map(([label, colour]) => ({ label, colour }));
}

export function layerName(id: keyof typeof LAYERS): string {
  return LAYERS[id].name;
}
