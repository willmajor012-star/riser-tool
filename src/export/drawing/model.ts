/**
 * Drawing model shared by the PDF and DXF exports (SPEC 9, 10): a plain
 * display list built from the engine results, so both files show the same
 * drawing as the screen. Model space is in millimetres with y up (CAD and PDF
 * convention). Pen widths, dash lengths and text sizes on paper are in paper
 * millimetres; text heights in the model are model millimetres (the paper
 * size times the drawing scale).
 *
 * Base linework sits on named layers (PDF optional content, DXF layers).
 * Services and zones are markups: in the PDF each becomes an editable
 * annotation (Bluebeam markup), in the DXF its linework on a layer per
 * discipline or zone type.
 */
import type { Tier } from '../../engine/types.ts';

export type Pt = [number, number];

export interface Pen {
  colour: string;
  /** Paper mm. */
  width: number;
  /** Paper mm, on/off. */
  dash?: number[];
}

export interface Paint {
  colour: string;
  /** 0 to 1. */
  opacity: number;
}

export type Shape =
  | { type: 'rect'; x: number; y: number; w: number; h: number }
  | { type: 'circle'; cx: number; cy: number; r: number }
  | { type: 'poly'; pts: Pt[]; closed: boolean }
  /** Counter-clockwise from start to end, degrees from +x. */
  | { type: 'arc'; cx: number; cy: number; r: number; start: number; end: number }
  | {
      type: 'text';
      x: number;
      y: number;
      text: string;
      /** Model mm (cap height is about 0.7 of this). */
      height: number;
      anchor: 'start' | 'middle' | 'end';
      /** Centre the text on y rather than sitting it on its baseline. */
      middle?: boolean;
      /** Degrees counter-clockwise. */
      angle?: number;
      bold?: boolean;
      /** White outline behind the text, so it reads over linework (PDF only). */
      halo?: boolean;
    };

export interface Item {
  layer: LayerId;
  shape: Shape;
  stroke?: Pen;
  /** Fill; for text, the text colour. */
  fill?: Paint;
}

/** A service or zone: one editable markup. */
export interface Markup {
  /** Unique name (PDF /NM), e.g. "R1/SA" or "R1/opening/L01". */
  key: string;
  /** Bluebeam Subject: the service type or zone type, so markups can be counted and filtered. */
  subject: string;
  /** Short tag, the service ID. */
  label: string;
  /** Bluebeam Comments: ID, size and notes. */
  contents: string;
  layer: LayerId;
  colour: string;
  /** The markup's own shape (what Bluebeam redraws if restyled). */
  shape: { type: 'rect'; x: number; y: number; w: number; h: number } | { type: 'circle'; cx: number; cy: number; r: number } | { type: 'poly'; pts: Pt[] };
  dash?: number[];
  /** What it looks like: the full drawing of the service or zone, labels included. */
  items: Item[];
  /**
   * How the PDF makes it (D98): a shape markup (default), or a length
   * measurement between `ends` that Bluebeam reads in mm at the drawing scale
   * and re-measures when it is stretched.
   */
  kind?: 'shape' | 'dimension';
  ends?: [Pt, Pt];
}

export interface LegendEntry {
  label: string;
  stroke?: Pen;
  fill?: Paint;
  hatch?: boolean;
  /** A short line rather than a box (dimension colours). */
  line?: boolean;
}

export interface Drawing {
  /** Short name for bookmarks and file contents, e.g. "R1 plan, L00-L03". */
  name: string;
  kind: 'plan' | 'section';
  /** Scale 1:denom. */
  denom: number;
  /** Title lines: project and riser, drawing, rulebook and date (the design-aid note is added by the sheet). */
  title: string[];
  items: Item[];
  markups: Markup[];
  legend: LegendEntry[];
}

/** Layers: PDF optional content group names and DXF layer names (R12: capitals, digits, - and _). */
export const LAYERS = {
  walls: { name: 'Walls and slabs', dxf: 'RT-WALLS' },
  hatch: { name: 'Wall hatching', dxf: 'RT-HATCH' },
  levels: { name: 'Levels and ceiling voids', dxf: 'RT-LEVELS' },
  dims: { name: 'Dimensions', dxf: 'RT-DIMS' },
  gaps: { name: 'Gap dimensions (RAG)', dxf: 'RT-DIMS-GAPS' },
  notes: { name: 'Notes', dxf: 'RT-NOTES' },
  sheet: { name: 'Title block and legend', dxf: 'RT-TITLE' },
  static: { name: 'Drawing copy without markups (switch on if markups are hidden)', dxf: 'RT-STATIC' },
  'svc-ductwork': { name: 'Services - ductwork', dxf: 'M-SVC-DUCTWORK' },
  'svc-pipework': { name: 'Services - pipework', dxf: 'M-SVC-PIPEWORK' },
  'svc-refrigerant': { name: 'Services - refrigerant', dxf: 'M-SVC-REFRIGERANT' },
  'svc-electrical': { name: 'Services - electrical', dxf: 'E-SVC-ELECTRICAL' },
  'svc-containment': { name: 'Services - containment', dxf: 'E-SVC-CONTAINMENT' },
  'zone-front': { name: 'Zones - front access', dxf: 'Z-FRONT-ACCESS' },
  'zone-walkin': { name: 'Zones - walk-in working space', dxf: 'Z-WALK-IN' },
  'zone-future': { name: 'Zones - future allowance', dxf: 'Z-FUTURE' },
  'zone-spare': { name: 'Zones - spare capacity', dxf: 'Z-SPARE' },
  'zone-opening': { name: 'Zones - slab openings', dxf: 'Z-SLAB-OPENING' },
  'zone-damper': { name: 'Zones - fire dampers', dxf: 'Z-DAMPER' },
  'zone-valves': { name: 'Zones - valve sets', dxf: 'Z-VALVES' },
  'zone-branch-kit': { name: 'Zones - branch kits', dxf: 'Z-BRANCH-KIT' },
  'zone-tap-off': { name: 'Zones - tap-offs and controls', dxf: 'Z-TAP-OFF' },
  'zone-end-zone': { name: 'Zones - end zones', dxf: 'Z-END-ZONE' },
  'zone-access-panel': { name: 'Zones - access panels', dxf: 'Z-ACCESS-PANEL' },
} as const;

export type LayerId = keyof typeof LAYERS;

/** Layers hidden when the file opens (shown on screen only when asked for). */
export const LAYERS_OFF: LayerId[] = ['zone-spare', 'static'];

export const TIER_COLOUR: Record<Tier, string> = { red: '#c62828', 'needs-value': '#7b1fa2', amber: '#e08a00', green: '#2e7d32', info: '#607d8b' };

/** Slab openings: not a pass or fail, so not a RAG colour. */
export const OPENING_COLOUR = '#00838f';

export const INK = '#1d2430';

/** Screen pixel widths and dashes to paper mm (the screen strokes are about a quarter of a millimetre). */
const PX = 0.18; // not-a-rule: drawing style, paper mm per screen pixel of stroke
const DASH = 0.5; // not-a-rule: drawing style, paper mm per screen pixel of dash
export function pen(colour: string, px: number, dashPx?: number[]): Pen {
  return { colour, width: px * PX, dash: dashPx?.map((d) => d * DASH) };
}

/** Rect in engine plan coordinates (y from the back wall towards the door). */
export interface PlanRect {
  x: number;
  y: number;
  w: number;
  d: number;
}

/** 45 degree hatch lines inside a rectangle, on a grid common to all rectangles so neighbours line up. */
export function hatchLines(r: { x: number; y: number; w: number; h: number }, spacing: number, dir: 1 | -1): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  const step = spacing * Math.SQRT2;
  const x0 = r.x;
  const x1 = r.x + r.w;
  const y0 = r.y;
  const y1 = r.y + r.h;
  if (!(r.w > 0 && r.h > 0 && spacing > 0)) return out;
  // dir 1: lines y = x - c; dir -1: lines y = c - x.
  const cMin = dir === 1 ? x0 - y1 : x0 + y0;
  const cMax = dir === 1 ? x1 - y0 : x1 + y1;
  for (let k = Math.ceil(cMin / step); k * step <= cMax; k++) {
    const c = k * step;
    const a = dir === 1 ? Math.max(x0, y0 + c) : Math.max(x0, c - y1);
    const b = dir === 1 ? Math.min(x1, y1 + c) : Math.min(x1, c - y0);
    if (b - a <= 1e-6) continue;
    const y = (x: number) => (dir === 1 ? x - c : c - x);
    out.push([
      [a, y(a)],
      [b, y(b)],
    ]);
  }
  return out;
}

/** A flat-oval (stadium) outline as points. */
export function stadium(r: { x: number; y: number; w: number; h: number }, segments = 8): Pt[] {
  const rad = Math.min(r.w, r.h) / 2;
  const pts: Pt[] = [];
  const corner = (cx: number, cy: number, from: number) => {
    for (let i = 0; i <= segments; i++) {
      const a = ((from + (90 * i) / segments) * Math.PI) / 180;
      pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
    }
  };
  corner(r.x + r.w - rad, r.y + r.h - rad, 0);
  corner(r.x + rad, r.y + r.h - rad, 90);
  corner(r.x + rad, r.y + rad, 180);
  corner(r.x + r.w - rad, r.y + rad, 270);
  return pts;
}

/** Bounding box of items (text estimated from its height). */
export function bounds(items: Item[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const { shape: s } of items) {
    if (s.type === 'rect') {
      add(s.x, s.y);
      add(s.x + s.w, s.y + s.h);
    } else if (s.type === 'circle' || s.type === 'arc') {
      add(s.cx - s.r, s.cy - s.r);
      add(s.cx + s.r, s.cy + s.r);
    } else if (s.type === 'poly') for (const [x, y] of s.pts) add(x, y);
    else {
      const len = textWidth(s.text, s.height, s.bold);
      const a = ((s.angle ?? 0) * Math.PI) / 180;
      const start = s.anchor === 'start' ? 0 : s.anchor === 'middle' ? -len / 2 : -len;
      const lo = s.middle ? -s.height * 0.5 : -s.height * 0.25;
      const hi = s.middle ? s.height * 0.5 : s.height * 0.8;
      for (const [u, v] of [
        [start, lo],
        [start + len, lo],
        [start, hi],
        [start + len, hi],
      ] as Pt[])
        add(s.x + u * Math.cos(a) - v * Math.sin(a), s.y + u * Math.sin(a) + v * Math.cos(a));
    }
  }
  return { x0, y0, x1, y1 };
}

/** Helvetica advance widths (per 1000 em) for printable ASCII; others count as an "n". */
const HELV =
  '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584'
    .split(',')
    .map(Number);

/** Text width in the same units as its height, for Helvetica (bold about 6 % wider). */
export function textWidth(text: string, height: number, bold = false): number {
  let w = 0;
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c <= 126 ? HELV[c - 32]! : 556;
  }
  return (w / 1000) * height * (bold ? 1.06 : 1);
}
