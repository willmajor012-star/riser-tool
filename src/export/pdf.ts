/**
 * Bluebeam-ready PDF (SPEC 10): A3 sheets with plans (one per floor
 * configuration), sections, the riser schedule and the checks summary.
 *
 *  - Base linework (walls, slabs, levels, dimensions, notes, title block) is
 *    vector, on named layers (PDF optional content groups).
 *  - Each service and zone is an editable annotation (Square, Circle or
 *    Polygon): Subject = service or zone type, Comments = ID, size and notes,
 *    colour = the service type's colour, on its discipline or zone layer. It
 *    shows in Bluebeam's Markups List and can be moved, restyled and counted.
 *    Its appearance is the full drawing of the service (insulation, joints,
 *    label), so it looks the same as the screen until restyled.
 *  - The same services and zones are also drawn in the page content, on the
 *    same layers (D81), so viewers and prints that hide markups (Windows and
 *    Outlook previews, phones, "document only" printing) still show them.
 *  - Each drawing sheet carries a viewport with its scale, so Bluebeam's
 *    measure tools read true millimetres.
 * Decision D73. Text is Helvetica (WinAnsi): characters outside it are
 * replaced (>= for the "greater or equal" sign and so on).
 */
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef, PDFString, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ProjectRun } from '../engine/index.ts';
import type { RiserResult, ServiceLibrary } from '../engine/types.ts';
import type { Project, Riser } from '../project/schema.ts';
import type { XCell } from '../rules/excel.ts';
import { bounds, INK, LAYERS, LAYERS_OFF, type Drawing, type Item, type LayerId, type Markup } from './drawing/model.ts';
import { drawingArea, LEGEND_W, legendBlock, MARGIN, pageSize, placeOnSheet, planSheets, sectionSheets, servicesShown, TITLE_H, titleBlock, type Orientation, type Sheet } from './drawing/sheet.ts';
import { scheduleWorkbook } from './schedule.ts';

const PT = 72 / 25.4; // not-a-rule: unit conversion, points per mm

export interface DrawingsInput {
  project: Project;
  run: ProjectRun;
  library: ServiceLibrary;
  /** Risers to include, in this order. */
  riserIds: string[];
  /** Tool version for the title block, e.g. "v0.5". */
  version: string;
}

/** A page to write: a drawing sheet or a table page. */
type Page = { kind: 'drawing'; sheet: Sheet; riser: Riser } | { kind: 'table'; title: string; name: string; blocks: TableBlock[]; riser?: Riser };

interface Column {
  label: string;
  /** Relative width. */
  width: number;
  right?: boolean;
}

interface TableBlock {
  heading: string;
  columns: Column[];
  rows: string[][];
  /** Column holding a status (Red, Amber...) to colour. */
  status?: number;
}

const num = (n: number) => {
  const s = (Math.round(n * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as [number, number, number];
}
const colourOps = (hex: string, op: 'rg' | 'RG') => `${rgb(hex).map(num).join(' ')} ${op}`;

/** Characters Helvetica (WinAnsi) can't show, replaced with plain text. */
const REPLACE: Record<string, string> = { '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '≈': '~', '−': '-', '✓': 'ok', '🔒': '', '⚠': '!', '·': '-', ' ': ' ', ' ': ' ' };

const STATUS_FILL: Record<string, string> = { Red: '#f8dada', 'Needs a value': '#ebddf3', Amber: '#fce8c8', Green: '#e3f1e4' };

class Writer {
  readonly doc: PDFDocument;
  private font!: PDFFont;
  private bold!: PDFFont;
  private charset = new Set<number>();
  private fontsRef!: PDFRef;
  private gsDict!: PDFDict;
  private gsRef!: PDFRef;
  private propsDict!: PDFDict;
  private propsRef!: PDFRef;
  private gs = new Map<string, string>();
  readonly ocgs = new Map<LayerId, { ref: PDFRef; tag: string }>();

  constructor(doc: PDFDocument) {
    this.doc = doc;
  }

  async init(): Promise<void> {
    this.font = await this.doc.embedFont(StandardFonts.Helvetica);
    this.bold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.charset = new Set(this.font.getCharacterSet());
    const c = this.doc.context;
    this.fontsRef = c.register(c.obj({ F1: this.font.ref, F2: this.bold.ref }));
    this.gsDict = c.obj({});
    this.gsRef = c.register(this.gsDict);
    this.propsDict = c.obj({});
    this.propsRef = c.register(this.propsDict);
  }

  resources(): PDFDict {
    return this.doc.context.obj({ Font: this.fontsRef, ExtGState: this.gsRef, Properties: this.propsRef });
  }

  /** Text Helvetica can show. */
  clean(text: string): string {
    let out = '';
    for (const ch of text) {
      const r = REPLACE[ch] ?? ch;
      for (const c of r) out += this.charset.has(c.codePointAt(0)!) ? c : '?';
    }
    return out;
  }

  width(text: string, size: number, bold = false): number {
    return (bold ? this.bold : this.font).widthOfTextAtSize(this.clean(text), size);
  }

  hex(text: string, bold = false): string {
    return (bold ? this.bold : this.font).encodeText(this.clean(text)).toString();
  }

  opacity(a: number): string {
    const k = num(a);
    let name = this.gs.get(k);
    if (!name) {
      name = `GS${this.gs.size + 1}`;
      this.gs.set(k, name);
      this.gsDict.set(PDFName.of(name), this.doc.context.obj({ Type: 'ExtGState', ca: a }));
    }
    return name;
  }

  ocg(layer: LayerId): { ref: PDFRef; tag: string } {
    let o = this.ocgs.get(layer);
    if (!o) {
      const ref = this.doc.context.register(this.doc.context.obj({ Type: 'OCG', Name: PDFHexString.fromText(LAYERS[layer].name) }));
      o = { ref, tag: `OC${this.ocgs.size + 1}` };
      this.ocgs.set(layer, o);
      this.propsDict.set(PDFName.of(o.tag), ref);
    }
    return o;
  }
}

/** Model (or paper) mm to page points: a scale and an offset, no rotation. */
interface Tf {
  /** Points per unit. */
  s: number;
  x: number;
  y: number;
}
const X = (tf: Tf, x: number) => tf.x + x * tf.s;
const Y = (tf: Tf, y: number) => tf.y + y * tf.s;

/** Content stream operators for items. Layers open and close as they change (keeping the drawing order). */
function itemOps(w: Writer, items: Item[], tf: Tf, layered: boolean, opts: { fillScale?: number } = {}): string {
  const out: string[] = [];
  let open: LayerId | null = null;
  for (const it of items) {
    if (layered && it.layer !== open) {
      if (open) out.push('EMC');
      out.push(`/OC /${w.ocg(it.layer).tag} BDC`);
      open = it.layer;
    }
    out.push(...shapeOps(w, it, tf, opts.fillScale ?? 1));
  }
  if (open) out.push('EMC');
  return out.join('\n');
}

function shapeOps(w: Writer, it: Item, tf: Tf, fillScale: number): string[] {
  const s = it.shape;
  const out: string[] = ['q'];
  if (s.type === 'text') {
    const size = s.height * tf.s;
    if (!(size > 0) || !s.text) return [];
    const a = ((s.angle ?? 0) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const wd = w.width(s.text, size, s.bold);
    const dx = s.anchor === 'start' ? 0 : s.anchor === 'middle' ? -wd / 2 : -wd;
    const dy = s.middle ? -size * 0.35 : 0;
    const x = X(tf, s.x) + dx * cos - dy * sin;
    const y = Y(tf, s.y) + dx * sin + dy * cos;
    const tm = `${num(cos)} ${num(sin)} ${num(-sin)} ${num(cos)} ${num(x)} ${num(y)} Tm`;
    const font = s.bold ? '/F2' : '/F1';
    const hex = w.hex(s.text, s.bold);
    if (s.halo) out.push(`BT ${font} ${num(size)} Tf 1 Tr 1 1 1 RG ${num(size * 0.22)} w 1 j ${tm} ${hex} Tj ET`);
    out.push(`BT ${font} ${num(size)} Tf 0 Tr ${colourOps(it.fill?.colour ?? INK, 'rg')} ${tm} ${hex} Tj ET`);
    out.push('Q');
    return out;
  }
  const fill = it.fill;
  const stroke = it.stroke;
  if (fill) {
    const a = Math.min(1, fill.opacity * fillScale);
    if (a < 1) out.push(`/${w.opacity(a)} gs`);
    out.push(colourOps(fill.colour, 'rg'));
  }
  if (stroke) {
    out.push(colourOps(stroke.colour, 'RG'), `${num(stroke.width * PT)} w`, stroke.dash?.length ? `[${stroke.dash.map((d) => num(d * PT)).join(' ')}] 0 d` : '[] 0 d');
  }
  if (s.type === 'rect') out.push(`${num(X(tf, s.x))} ${num(Y(tf, s.y))} ${num(s.w * tf.s)} ${num(s.h * tf.s)} re`);
  else if (s.type === 'circle') out.push(circlePath(X(tf, s.cx), Y(tf, s.cy), s.r * tf.s));
  else if (s.type === 'poly' || s.type === 'arc') {
    const pts =
      s.type === 'poly'
        ? s.pts
        : (() => {
            const sweep = (((s.end - s.start) % 360) + 360) % 360 || 360;
            const n = Math.max(4, Math.ceil(sweep / 6));
            return Array.from({ length: n + 1 }, (_, i) => {
              const a = ((s.start + (sweep * i) / n) * Math.PI) / 180;
              return [s.cx + s.r * Math.cos(a), s.cy + s.r * Math.sin(a)] as [number, number];
            });
          })();
    if (pts.length < 2) return [];
    out.push(pts.map(([x, y], i) => `${num(X(tf, x))} ${num(Y(tf, y))} ${i ? 'l' : 'm'}`).join(' ') + (s.type === 'poly' && s.closed ? ' h' : ''));
  }
  const closed = s.type === 'rect' || s.type === 'circle' || (s.type === 'poly' && s.closed);
  out.push(fill && closed ? (stroke ? 'B' : 'f') : stroke ? 'S' : 'n', 'Q');
  return out;
}

function circlePath(cx: number, cy: number, r: number): string {
  const k = r * 0.5523; // not-a-rule: Bezier constant for a quarter circle
  return [
    `${num(cx + r)} ${num(cy)} m`,
    `${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c`,
    `${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c`,
    `${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c`,
    `${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c h`,
  ].join(' ');
}

/** Zones are drawn lighter so the linework under them shows through (annotations sit on top of the page). */
const ZONE_FILL_OPACITY = 0.45; // not-a-rule: drawing style

function annotation(w: Writer, page: PDFPage, m: Markup, tf: Tf, when: PDFString): PDFRef {
  const c = w.doc.context;
  const b = bounds(m.items);
  const pad = 2;
  const rect = [X(tf, b.x0) - pad, Y(tf, b.y0) - pad, X(tf, b.x1) + pad, Y(tf, b.y1) + pad];
  const ap = c.register(c.flateStream(itemOps(w, m.items, tf, false, { fillScale: m.layer.startsWith('zone-') ? ZONE_FILL_OPACITY : 1 }), { Type: 'XObject', Subtype: 'Form', BBox: rect, Resources: w.resources() }));
  const [r, g, bl] = rgb(m.colour);
  const dict: Record<string, unknown> = {
    Type: 'Annot',
    Rect: rect,
    Contents: PDFHexString.fromText(m.contents),
    Subj: PDFHexString.fromText(m.subject),
    T: PDFHexString.fromText('Riser tool'),
    NM: PDFHexString.fromText(m.key),
    M: when,
    CreationDate: when,
    F: 4,
    C: [r, g, bl],
    BS: m.dash?.length ? { Type: 'Border', W: 1, S: 'D', D: m.dash.map((d) => Math.max(0.5, Math.round(d * PT * 10) / 10)) } : { Type: 'Border', W: 1, S: 'S' },
    AP: { N: ap },
    OC: w.ocg(m.layer).ref,
    P: page.ref,
  };
  if (m.kind === 'dimension' && m.ends) {
    // A Bluebeam length measurement (D98): the line, measured in mm at the drawing scale.
    const [[x1, y1], [x2, y2]] = m.ends;
    const fmt = (u: string, k: number, prec: number) => ({ Type: 'NumberFormat', U: PDFString.of(u), C: k, D: prec, F: 'D' });
    dict.Subtype = 'Line';
    dict.L = [X(tf, x1), Y(tf, y1), X(tf, x2), Y(tf, y2)];
    dict.IT = 'LineDimension';
    dict.LE = ['None', 'None'];
    dict.LL = 0;
    dict.Cap = true;
    dict.CP = 'Inline';
    dict.Measure = { Type: 'Measure', Subtype: 'RL', R: PDFString.of(`1 mm = ${num(1 / tf.s / PT)} mm`), X: [fmt('mm', 1 / tf.s, 1)], D: [fmt('mm', 1, 1)], A: [fmt('m2', 1e-6, 100)] };
  } else if (m.shape.type === 'poly') {
    dict.Subtype = 'Polygon';
    dict.Vertices = m.shape.pts.flatMap(([x, y]) => [X(tf, x), Y(tf, y)]);
  } else {
    const box = m.shape.type === 'rect' ? [m.shape.x, m.shape.y, m.shape.x + m.shape.w, m.shape.y + m.shape.h] : [m.shape.cx - m.shape.r, m.shape.cy - m.shape.r, m.shape.cx + m.shape.r, m.shape.cy + m.shape.r];
    dict.Subtype = m.shape.type === 'rect' ? 'Square' : 'Circle';
    dict.RD = [Math.max(0, X(tf, box[0]!) - rect[0]!), Math.max(0, Y(tf, box[1]!) - rect[1]!), Math.max(0, rect[2]! - X(tf, box[2]!)), Math.max(0, rect[3]! - Y(tf, box[3]!))];
  }
  return c.register(c.obj(dict as never));
}

/** Title block and frame on any page (paper mm). */
function sheetOps(w: Writer, o: Orientation, title: string[], scale: string, sheetNo: string, version: string): string {
  const p = pageSize(o);
  const tf: Tf = { s: PT, x: MARGIN * PT, y: MARGIN * PT };
  const frame: Item = { layer: 'sheet', shape: { type: 'rect', x: -MARGIN / 2, y: -MARGIN / 2, w: p.w - MARGIN, h: p.h - MARGIN }, stroke: { colour: INK, width: 0.35 } };
  return itemOps(w, [frame, ...titleBlock({ lines: title, scale, sheet: sheetNo, tool: `Riser tool ${version}` }, p.w - 2 * MARGIN)], tf, true);
}

function drawingPage(w: Writer, page: PDFPage, sheet: Sheet, sheetNo: string, version: string, when: PDFString): void {
  const d = sheet.drawing;
  const { ox, oy } = placeOnSheet(sheet);
  const tf: Tf = { s: PT / d.denom, x: ox * PT, y: oy * PT };
  const p = pageSize(sheet.orientation);
  const legend = legendBlock(d.legend, servicesShown(d));
  const lx = p.w - MARGIN - LEGEND_W;
  const legendTf: Tf = { s: PT, x: lx * PT, y: (p.h - MARGIN) * PT };
  // Everything on the drawing is a Bluebeam markup (D98). A copy is also drawn in the page (D81) for viewers and
  // prints that hide markups, on its own layer that starts off: in Bluebeam a markup moved, stretched or deleted
  // leaves nothing behind. Layers that start off (spare capacity) stay markups only.
  const drawn = d.markups
    .filter((m) => !LAYERS_OFF.includes(m.layer))
    .map((m) => itemOps(w, m.items.map((it) => ({ ...it, layer: 'static' as LayerId })), tf, true, { fillScale: m.layer.startsWith('zone-') ? ZONE_FILL_OPACITY : 1 }));
  const content = [itemOps(w, d.items, tf, true), ...drawn, itemOps(w, legend.items, legendTf, true), sheetOps(w, sheet.orientation, d.title, `1:${d.denom} at A3`, sheetNo, version)].join('\n');
  page.node.set(PDFName.of('Contents'), w.doc.context.register(w.doc.context.flateStream(content)));
  const annots = d.markups.map((m) => annotation(w, page, m, tf, when));
  if (annots.length) page.node.set(PDFName.of('Annots'), w.doc.context.obj(annots));
  // Viewport with the drawing scale, so measurements read in mm.
  const a = drawingArea(sheet.orientation);
  const perPt = d.denom / PT; // model mm per point
  const fmt = (u: string, c: number, prec: number) => ({ Type: 'NumberFormat', U: PDFString.of(u), C: c, D: prec, F: 'D' });
  const vp = w.doc.context.obj({
    Type: 'Viewport',
    BBox: [a.x * PT, a.y * PT, (a.x + a.w) * PT, (a.y + a.h) * PT],
    Name: PDFHexString.fromText(`${d.name} 1:${d.denom}`),
    Measure: { Type: 'Measure', Subtype: 'RL', R: PDFString.of(`1 mm = ${d.denom} mm`), X: [fmt('mm', perPt, 1)], D: [fmt('mm', 1, 1)], A: [fmt('m2', 1e-6, 100)] },
  });
  page.node.set(PDFName.of('VP'), w.doc.context.obj([vp]));
}

/** Wrap text to a width (points). */
function wrap(w: Writer, text: string, width: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (w.width(next, size, bold) <= width || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
      // A single word wider than the column: cut it.
      while (w.width(line, size, bold) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && w.width(line.slice(0, cut), size, bold) > width) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

const TABLE_TEXT = 6.5; // not-a-rule: sheet layout, points
const LINE_H = TABLE_TEXT * 1.25; // not-a-rule: sheet layout, points
const CELL_PAD = 2; // not-a-rule: sheet layout, points
const GAP_TABLE = 4; // not-a-rule: sheet layout, paper mm above the title block

/** Lay table blocks out on as many landscape pages as they need; returns each page's operators. */
function tablePages(w: Writer, title: string, blocks: TableBlock[]): string[] {
  const p = pageSize('landscape');
  const left = MARGIN * PT;
  const width = (p.w - 2 * MARGIN) * PT;
  const top = (p.h - MARGIN) * PT;
  const bottom = (MARGIN + TITLE_H + GAP_TABLE) * PT;
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = top;
  const newPage = (cont: boolean) => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = top;
    const t = `${title}${cont ? ' (continued)' : ''}`;
    ops.push(`BT /F2 11 Tf 0 Tr ${colourOps(INK, 'rg')} 1 0 0 1 ${num(left)} ${num(y - 12)} Tm ${w.hex(t, true)} Tj ET`);
    y -= 22;
  };
  newPage(false);
  const text = (x: number, yy: number, t: string, size: number, bold = false, colour = INK) => ops.push(`BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf 0 Tr ${colourOps(colour, 'rg')} 1 0 0 1 ${num(x)} ${num(yy)} Tm ${w.hex(t, bold)} Tj ET`);
  const box = (x: number, yy: number, wd: number, h: number, fill?: string) => ops.push(`q ${fill ? `${colourOps(fill, 'rg')} ` : ''}${colourOps('#9aa5b1', 'RG')} 0.4 w ${num(x)} ${num(yy)} ${num(wd)} ${num(h)} re ${fill ? 'B' : 'S'} Q`);
  for (const blk of blocks) {
    const total = blk.columns.reduce((s, c) => s + c.width, 0);
    const widths = blk.columns.map((c) => (c.width / total) * width);
    const xs = widths.map((_, i) => left + widths.slice(0, i).reduce((s, v) => s + v, 0));
    const header = () => {
      const lines = blk.columns.map((c, i) => wrap(w, c.label, widths[i]! - 2 * CELL_PAD, TABLE_TEXT, true));
      const h = Math.max(...lines.map((l) => l.length)) * LINE_H + 2 * CELL_PAD;
      blk.columns.forEach((_, i) => {
        box(xs[i]!, y - h, widths[i]!, h, '#e8ecf1');
        lines[i]!.forEach((l, k) => text(xs[i]! + CELL_PAD, y - CELL_PAD - (k + 1) * LINE_H + 2, l, TABLE_TEXT, true));
      });
      y -= h;
    };
    if (y - 60 < bottom) newPage(true);
    text(left, y - 10, blk.heading, 9, true);
    y -= 16;
    if (!blk.rows.length) {
      text(left, y - 8, 'None.', TABLE_TEXT, false, '#5b6676');
      y -= 18;
      continue;
    }
    header();
    for (const row of blk.rows) {
      const lines = blk.columns.map((_, i) => wrap(w, row[i] ?? '', widths[i]! - 2 * CELL_PAD, TABLE_TEXT));
      const h = Math.max(...lines.map((l) => l.length)) * LINE_H + 2 * CELL_PAD;
      if (y - h < bottom) {
        newPage(true);
        text(left, y - 10, `${blk.heading} (continued)`, 9, true);
        y -= 16;
        header();
      }
      blk.columns.forEach((c, i) => {
        const fill = blk.status === i ? STATUS_FILL[row[i] ?? ''] : undefined;
        box(xs[i]!, y - h, widths[i]!, h, fill);
        lines[i]!.forEach((l, k) => {
          const tx = c.right ? xs[i]! + widths[i]! - CELL_PAD - w.width(l, TABLE_TEXT) : xs[i]! + CELL_PAD;
          text(tx, y - CELL_PAD - (k + 1) * LINE_H + 2, l, TABLE_TEXT);
        });
      });
      y -= h;
    }
    y -= 14;
  }
  pages.push(ops);
  return pages.map((o) => o.join('\n'));
}

const cell = (v: XCell | undefined): string => (v === null || v === undefined ? '' : typeof v === 'object' ? String((v as { text?: unknown }).text ?? '') : String(v));

/** Pick named columns from a schedule tab, rows for one riser (or all). */
function pick(rows: XCell[][], headers: XCell[], wanted: [string, number, boolean?][], riserId?: string): { columns: Column[]; rows: string[][] } {
  const idx = wanted.map(([h]) => headers.findIndex((x) => x === h));
  return {
    columns: wanted.map(([label, width, right]) => ({ label: label.replace(/ \(mm\)$/, ''), width, right })),
    rows: rows.filter((r) => riserId === undefined || r[0] === riserId).map((r) => idx.map((i) => (i < 0 ? '' : cell(r[i])))),
  };
}

const HEAD = 4; // rows above the headers on each schedule tab (see schedule.ts)

export async function drawingsPdf(input: DrawingsInput): Promise<Uint8Array> {
  const { project, run, library, version } = input;
  const doc = await PDFDocument.create();
  const w = new Writer(doc);
  await w.init();
  const when = PDFString.fromDate(new Date());
  const book = scheduleWorkbook(project, run, library);
  const tab = (name: string) => {
    const s = book.sheets.find((x) => x.name === name)!;
    return { headers: s.rows[HEAD]!, rows: s.rows.slice(HEAD + 1) };
  };
  const pairs = input.riserIds
    .map((id) => ({ riser: project.risers.find((r) => r.id === id), res: run.risers.find((r) => r.riserId === id) }))
    .filter((x): x is { riser: Riser; res: RiserResult } => !!x.riser && !!x.res);

  // Plan the pages first, so each knows its sheet number.
  const pages: Page[] = [];
  if (pairs.length > 1) {
    const t = tab('Risers');
    pages.push({
      kind: 'table',
      title: `Riser schedule - ${project.details.name}`,
      name: 'Riser schedule',
      blocks: [
        {
          heading: 'Risers',
          ...pick(t.rows, t.headers, [['Riser', 6], ['Name', 16], ['Levels', 12], ['Mode', 7], ['Fire strategy', 14], ['Access', 8], ['Internal width (mm)', 7, true], ['Internal depth (mm)', 7, true], ['Squeezed width (mm)', 7, true], ['Squeezed depth (mm)', 7, true], ['Services', 6, true], ['Status', 9], ['Spare capacity (full height, one more of each)', 30]]),
          status: 11,
        },
      ],
    });
  }
  for (const { riser, res } of pairs) {
    for (const sheet of [...planSheets({ project, riser, res, library }), ...sectionSheets({ project, riser, res, library })]) pages.push({ kind: 'drawing', sheet, riser });
    const svc = tab('Services');
    const open = tab('Slab openings');
    const lv = tab('Levels');
    const chk = tab('Checks');
    pages.push({
      kind: 'table',
      riser,
      title: `Riser ${riser.id} ${riser.name} - schedule`,
      name: `${riser.id} schedule`,
      blocks: [
        { heading: 'Services', ...pick(svc.rows, svc.headers, [['Service', 7], ['Type', 16], ['Discipline', 8], ['Size', 12], ['Overall width (mm)', 6, true], ['Overall depth (mm)', 6, true], ['Insulation (mm)', 6, true], ['From level', 6], ['To level', 6], ['Branches', 16], ['Wall', 5], ['Position', 9], ['Notes', 16]], riser.id) },
        { heading: 'Slab openings', ...pick(open.rows, open.headers, [['Levels', 14], ['Type', 16], ['Width (mm)', 7, true], ['Depth (mm)', 7, true], ['Services through it', 30], ['Separate apertures', 40]], riser.id) },
        { heading: 'Level by level', ...pick(lv.rows, lv.headers, [['Level', 6], ['FFL (mm)', 7, true], ['Floor to floor (mm)', 7, true], ['Services', 6, true], ['Services on this floor', 30], ['Internal width (mm)', 7, true], ['Internal depth (mm)', 7, true], ['Slab opening', 16], ['Opening width (mm)', 7, true], ['Opening depth (mm)', 7, true], ['Change from the floor below', 14]], riser.id) },
      ],
    });
    pages.push({
      kind: 'table',
      riser,
      title: `Riser ${riser.id} ${riser.name} - checks summary (worst first)`,
      name: `${riser.id} checks`,
      blocks: [{ heading: `Checks: ${res.counts.red} red, ${res.counts['needs-value']} need a value, ${res.counts.amber} amber, ${res.counts.green} green`, ...pick(chk.rows, chk.headers, [['Status', 8], ['Check', 11], ['Result', 50], ['Actual', 7, true], ['Recommended', 9, true], ['Practical', 8, true], ['Unit', 5], ['Rules', 12], ['Levels', 12], ['Services', 14]], riser.id), status: 0 }],
    });
  }

  // Table pages can run over; expand them now so the sheet count is right.
  type Out = { kind: 'drawing'; sheet: Sheet; riser: Riser } | { kind: 'table'; ops: string; title: string[]; name: string };
  const out: Out[] = [];
  const d = project.details;
  for (const pg of pages) {
    if (pg.kind === 'drawing') out.push(pg);
    else {
      const lines = [
        `${d.name}${d.number ? ` (${d.number})` : ''}${pg.riser ? ` - riser ${pg.riser.id} ${pg.riser.name}` : ''}`,
        pg.title.replace(/^Riser \S+ .*? - /, '').replace(/^./, (c) => c.toUpperCase()),
        `Rulebook ${project.rules.rulebook.name} ${project.rules.rulebook.version} - ${d.date}`,
      ];
      for (const ops of tablePages(w, pg.title, pg.blocks)) out.push({ kind: 'table', ops, title: lines, name: pg.name });
    }
  }

  const outline: { title: string; page: PDFPage }[] = [];
  out.forEach((pg, i) => {
    const no = `${i + 1} of ${out.length}`;
    if (pg.kind === 'drawing') {
      const size = pageSize(pg.sheet.orientation);
      const page = doc.addPage([size.w * PT, size.h * PT]);
      page.node.set(PDFName.of('Resources'), w.resources());
      drawingPage(w, page, pg.sheet, no, version, when);
      outline.push({ title: pg.sheet.drawing.name, page });
    } else {
      const size = pageSize('landscape');
      const page = doc.addPage([size.w * PT, size.h * PT]);
      page.node.set(PDFName.of('Resources'), w.resources());
      const content = `/OC /${w.ocg('notes').tag} BDC\n${pg.ops}\nEMC\n${sheetOps(w, 'landscape', pg.title, 'Not to scale', no, version)}`;
      page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(content)));
      if (!outline.some((o) => o.title === pg.name)) outline.push({ title: pg.name, page });
    }
  });

  // Layers panel: every layer used, the spare capacity layer off to start with (as on screen).
  const layers = [...w.ocgs.entries()].sort((a, b) => Object.keys(LAYERS).indexOf(a[0]) - Object.keys(LAYERS).indexOf(b[0]));
  const c = doc.context;
  doc.catalog.set(
    PDFName.of('OCProperties'),
    c.obj({
      OCGs: layers.map(([, o]) => o.ref),
      D: { Name: PDFHexString.fromText('Riser tool layers'), Order: layers.map(([, o]) => o.ref), BaseState: 'ON', OFF: layers.filter(([id]) => LAYERS_OFF.includes(id)).map(([, o]) => o.ref) },
    }),
  );

  // Bookmarks: one per drawing and table.
  if (outline.length) {
    const root = c.nextRef();
    const refs = outline.map(() => c.nextRef());
    outline.forEach((o, i) => {
      const item: Record<string, unknown> = { Title: PDFHexString.fromText(o.title), Parent: root, Dest: [o.page.ref, 'Fit'] };
      if (i > 0) item.Prev = refs[i - 1];
      if (i < refs.length - 1) item.Next = refs[i + 1];
      c.assign(refs[i]!, c.obj(item as never));
    });
    c.assign(root, c.obj({ Type: 'Outlines', First: refs[0]!, Last: refs[refs.length - 1]!, Count: refs.length }));
    doc.catalog.set(PDFName.of('Outlines'), root);
    doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  }

  doc.setTitle(`${d.name} - riser drawings`);
  doc.setSubject("Design aid - verify against current standards and manufacturers' data.");
  doc.setCreator(`Riser tool ${version}`);
  doc.setProducer(`Riser tool ${version} (pdf-lib)`);
  doc.setKeywords(['riser', 'Bluebeam', ...pairs.map((p) => p.riser.id)]);
  return doc.save({ useObjectStreams: false });
}

