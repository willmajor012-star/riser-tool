/**
 * DXF export (SPEC 10): the same drawings as the PDF, in model space at
 * true size (1 unit = 1 mm, $INSUNITS millimetres), with layers per
 * discipline and per zone type. Each sheet sits in its own A3 frame drawn at
 * its scale (an A3 at 1:50 is 21 x 14.85 m in model space), with the title
 * block and legend, so it plots as the PDF does. One riser per row, its plans
 * then its sections left to right. Written as DXF 2007 (AC1021) with
 * @tarikjabiri/dxf; decision D74.
 */
import { aciHex, DxfWriter, LWPolylineFlags, TextHorizontalAlignment, TextVerticalAlignment, Units, type CommonEntityOptions } from '@tarikjabiri/dxf';
import type { ProjectRun } from '../engine/index.ts';
import type { RiserResult, ServiceLibrary } from '../engine/types.ts';
import type { Project, Riser } from '../project/schema.ts';
import { INK, LAYERS, LAYERS_OFF, type Item, type LayerId, type Pen } from './drawing/model.ts';
import { legendBlock, LEGEND_W, MARGIN, pageSize, placeOnSheet, planSheets, sectionSheets, servicesShown, titleBlock, type Sheet } from './drawing/sheet.ts';

export interface DxfInput {
  project: Project;
  run: ProjectRun;
  library: ServiceLibrary;
  riserIds: string[];
  version: string;
}

/** DXF text height is the capital height; ours is the font size. */
const CAP = 0.7; // not-a-rule: Helvetica capital height as a share of the font size
/** Space between sheets, as a share of the larger sheet. */
const SHEET_GAP = 0.08; // not-a-rule: layout of sheets in model space

/** Default layer colours (AutoCAD colour index), so plain viewers still separate the layers. */
const LAYER_ACI: Record<LayerId, number> = {
  walls: 7,
  hatch: 8,
  levels: 8,
  dims: 7,
  gaps: 3,
  notes: 7,
  sheet: 7,
  static: 8,
  'svc-ductwork': 5,
  'svc-pipework': 1,
  'svc-refrigerant': 4,
  'svc-electrical': 6,
  'svc-containment': 30,
  'zone-front': 150,
  'zone-walkin': 3,
  'zone-future': 8,
  'zone-spare': 9,
  'zone-opening': 4,
  'zone-damper': 30,
  'zone-valves': 5,
  'zone-branch-kit': 3,
  'zone-tap-off': 6,
  'zone-end-zone': 8,
  'zone-access-panel': 7,
};

let aciTable: [number, number, number, number][] | null = null;
const hexRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
/** Nearest AutoCAD colour index, for viewers that ignore true colour. */
function nearestAci(hex: string): number {
  aciTable ??= Array.from({ length: 249 }, (_, i) => [i + 1, ...hexRgb(aciHex(i + 1))] as [number, number, number, number]).filter(([i]) => i !== 7);
  const [r, g, b] = hexRgb(hex);
  let best = 7;
  let dist = Infinity;
  for (const [i, ar, ag, ab] of aciTable) {
    const d = (r - ar) ** 2 + (g - ag) ** 2 + (b - ab) ** 2;
    if (d < dist) [best, dist] = [i, d];
  }
  return hex.toLowerCase() === INK ? 7 : best;
}

/** Text for DXF fonts: diameter, degree and plus-minus as AutoCAD codes. */
function dxfText(t: string): string {
  return t.replace(/Ø/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/🔒/g, '');
}

class Out {
  readonly dxf = new DxfWriter();
  private ltypes = new Map<string, string>();
  private layers = new Set<LayerId>();

  constructor() {
    this.dxf.setUnits(Units.Millimeters);
    this.dxf.setVariable('$MEASUREMENT', { 70: 1 });
    this.dxf.setVariable('$LTSCALE', { 40: 1 });
  }

  layer(id: LayerId): string {
    const name = LAYERS[id].dxf;
    if (!this.layers.has(id)) {
      this.layers.add(id);
      const aci = LAYER_ACI[id];
      // A negative colour turns the layer off (spare capacity starts hidden, as on screen).
      this.dxf.addLayer(name, LAYERS_OFF.includes(id) ? -aci : aci, 'Continuous');
    }
    return name;
  }

  /** A linetype for a dash pattern in paper mm; entities scale it by the drawing scale. */
  ltype(dash: number[] | undefined): string {
    if (!dash?.length) return 'Continuous';
    const key = dash.map((d) => Math.round(d * 100) / 100).join('-');
    let name = this.ltypes.get(key);
    if (!name) {
      name = `RT-DASH-${key.replace(/\./g, '_')}`;
      this.ltypes.set(key, name);
      this.dxf.addLType(name, `Riser tool dashes ${key} mm on paper`, dash.map((d, i) => (i % 2 ? -d : d)));
    }
    return name;
  }

  opts(layer: LayerId, colour: string, stroke: Pen | undefined, scale: number): CommonEntityOptions {
    return {
      layerName: this.layer(layer),
      colorNumber: nearestAci(colour),
      trueColor: String(parseInt(colour.replace('#', ''), 16)),
      lineType: this.ltype(stroke?.dash),
      lineTypeScale: stroke?.dash?.length ? scale : undefined,
    };
  }

  /** Items, moved by (dx, dy) after scaling by k (1 for model items, the drawing scale for paper items). */
  items(items: Item[], k: number, dx: number, dy: number, scale: number): void {
    const P = (x: number, y: number) => ({ x: dx + x * k, y: dy + y * k, z: 0 });
    for (const it of items) {
      const s = it.shape;
      if (s.type === 'text') {
        if (!s.text) continue;
        const h = s.anchor === 'middle' ? TextHorizontalAlignment.Center : s.anchor === 'end' ? TextHorizontalAlignment.Right : TextHorizontalAlignment.Left;
        const v = s.middle ? TextVerticalAlignment.Middle : TextVerticalAlignment.BaseLine;
        const at = P(s.x, s.y);
        const justified = h !== TextHorizontalAlignment.Left || v !== TextVerticalAlignment.BaseLine;
        this.dxf.addText(at, s.height * k * CAP, dxfText(s.text), {
          ...this.opts(it.layer, it.fill?.colour ?? INK, undefined, scale),
          rotation: s.angle ?? 0,
          horizontalAlignment: h,
          verticalAlignment: v,
          secondAlignmentPoint: justified ? at : undefined,
        });
        continue;
      }
      const stroke = it.stroke;
      if (!stroke) continue; // fills alone (solid dots) are left to the outline
      const o = this.opts(it.layer, stroke.colour, stroke, scale);
      if (s.type === 'rect') {
        this.dxf.addLWPolyline(
          [P(s.x, s.y), P(s.x + s.w, s.y), P(s.x + s.w, s.y + s.h), P(s.x, s.y + s.h)].map((p) => ({ point: { x: p.x, y: p.y } })),
          { ...o, flags: LWPolylineFlags.Closed },
        );
      } else if (s.type === 'circle') this.dxf.addCircle(P(s.cx, s.cy), s.r * k, o);
      else if (s.type === 'arc') this.dxf.addArc(P(s.cx, s.cy), s.r * k, s.start, s.end, o);
      else if (s.pts.length === 2 && !s.closed) this.dxf.addLine(P(...s.pts[0]!), P(...s.pts[1]!), o);
      else if (s.pts.length > 1) this.dxf.addLWPolyline(s.pts.map(([x, y]) => ({ point: { x: dx + x * k, y: dy + y * k } })), { ...o, flags: s.closed ? LWPolylineFlags.Closed : LWPolylineFlags.None });
    }
  }
}

/** One sheet in model space with its bottom-left corner at (x, y). */
function sheet(out: Out, sh: Sheet, x: number, y: number, no: string, version: string): void {
  const d = sh.drawing;
  const k = d.denom;
  const page = pageSize(sh.orientation);
  const { ox, oy } = placeOnSheet(sh);
  // The drawing itself, at true size.
  out.items(d.items, 1, x + ox * k, y + oy * k, k);
  for (const m of d.markups) out.items(m.items, 1, x + ox * k, y + oy * k, k);
  // Frame, title block and legend: paper mm times the scale.
  const frame: Item = { layer: 'sheet', shape: { type: 'rect', x: MARGIN / 2, y: MARGIN / 2, w: page.w - MARGIN, h: page.h - MARGIN }, stroke: { colour: INK, width: 0.35 } };
  out.items([frame], k, x, y, k);
  out.items(titleBlock({ lines: d.title, scale: `1:${k} at A3`, sheet: no, tool: `Riser tool ${version}` }, page.w - 2 * MARGIN), k, x + MARGIN * k, y + MARGIN * k, k);
  out.items(legendBlock(d.legend, servicesShown(d)).items, k, x + (page.w - MARGIN - LEGEND_W) * k, y + (page.h - MARGIN) * k, k);
}

export function drawingsDxf(input: DxfInput): string {
  const { project, run, library, version } = input;
  const out = new Out();
  const pairs = input.riserIds
    .map((id) => ({ riser: project.risers.find((r) => r.id === id), res: run.risers.find((r) => r.riserId === id) }))
    .filter((x): x is { riser: Riser; res: RiserResult } => !!x.riser && !!x.res);
  const rows = pairs.map(({ riser, res }) => [...planSheets({ project, riser, res, library }), ...sectionSheets({ project, riser, res, library })]);
  const total = rows.reduce((n, r) => n + r.length, 0);
  let y = 0;
  let n = 0;
  for (const row of rows) {
    const size = (s: Sheet) => ({ w: pageSize(s.orientation).w * s.drawing.denom, h: pageSize(s.orientation).h * s.drawing.denom });
    const tallest = Math.max(...row.map((s) => size(s).h));
    const gap = SHEET_GAP * Math.max(...row.map((s) => Math.max(size(s).w, size(s).h)));
    let x = 0;
    for (const s of row) {
      n++;
      sheet(out, s, x, y - size(s).h, `${n} of ${total}`, version);
      x += size(s).w + gap;
    }
    y -= tallest + gap;
  }
  return out.dxf.stringify();
}
