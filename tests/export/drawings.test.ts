/**
 * Drawing exports (SPEC 9, 10): the shared drawing model, the Bluebeam PDF
 * and the DXF, run on the benchmark projects.
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { runProject } from '../../src/engine/index.ts';
import { textWidth } from '../../src/export/drawing/model.ts';
import { planDrawing } from '../../src/export/drawing/plan.ts';
import { drawingArea, planSheets, sectionSheets, titleBlock } from '../../src/export/drawing/sheet.ts';
import { riserLevelGeoms } from '../../src/export/drawing/section.ts';
import { drawingsDxf } from '../../src/export/dxf.ts';
import { drawingsPdf } from '../../src/export/pdf.ts';
import { DESIGN_AID_NOTE } from '../../src/ui/constants.ts';
import { builtIn, library, loadProject } from '../engine/helpers.ts';

const bench = (name: string) => {
  const project = loadProject(`tests/benchmarks/${name}.riser.json`);
  const run = runProject(project, builtIn, library);
  const riser = project.risers[0]!;
  const res = run.risers[0]!;
  return { project, run, riser, res, input: { project, run, library, riserIds: project.risers.map((r) => r.id), version: 'v0.5' } };
};

const text = (v: unknown) => (v instanceof PDFHexString || v instanceof PDFString ? v.decodeText() : String(v));

describe('drawing model', () => {
  it('measures Helvetica text for every printable character', () => {
    expect(textWidth(' ', 1000)).toBeCloseTo(278);
    expect(textWidth('~', 1000)).toBeCloseTo(584);
    expect(textWidth('W', 1000)).toBeCloseTo(944);
  });

  it('draws each service true to scale as one markup, on its discipline layer', () => {
    const { project, riser, res } = bench('B2');
    const d = planDrawing({ project, riser, res, results: res.results, library, denom: 50 });
    const services = d.markups.filter((m) => m.layer.startsWith('svc-'));
    expect(services).toHaveLength(res.services.length);
    for (const p of res.services) {
      const m = services.find((x) => x.label === p.id)!;
      expect(m.contents.startsWith(`${p.id} - `)).toBe(true);
      if (m.shape.type === 'rect') {
        expect(m.shape.w).toBeCloseTo(p.outer.w);
        expect(m.shape.h).toBeCloseTo(p.outer.d);
        // y up, back wall at the top: the model y is the depth less the engine's y.
        expect(m.shape.y + m.shape.h).toBeCloseTo(res.depth - p.outer.y);
      }
    }
    expect(new Set(services.map((m) => m.layer))).toEqual(new Set(['svc-ductwork', 'svc-pipework', 'svc-refrigerant', 'svc-electrical', 'svc-containment']));
    expect(d.markups.some((m) => m.subject === 'Walk-in working space')).toBe(true);
  });

  it('carries the design-aid note in every title block', () => {
    const items = titleBlock({ lines: ['a', 'b', 'c'], scale: '1:10 at A3', sheet: '1 of 1', tool: 'Riser tool v0.5' }, 400);
    expect(items.some((i) => i.shape.type === 'text' && i.shape.text === DESIGN_AID_NOTE)).toBe(true);
  });

  it('fits each plan on A3 at a standard scale, one per floor configuration', () => {
    const { project, riser, res } = bench('B3');
    const sheets = planSheets({ project, riser, res, library });
    expect(sheets).toHaveLength(res.configurations.length);
    for (const s of sheets) expect([5, 10, 20, 25, 50, 100]).toContain(s.drawing.denom);
  });

  it('runs a tall section over several sheets at 1:50, every level once', () => {
    const { project, riser, res } = bench('B2');
    const sheets = sectionSheets({ project, riser, res, library });
    expect(sheets.length).toBeGreaterThan(1);
    for (const s of sheets) expect(s.drawing.denom).toBeLessThanOrEqual(50);
    const levels = riserLevelGeoms(project, riser).map((l) => l.id);
    const shown = sheets.flatMap((s) => /, (L\S+) to (L\S+)/.exec(s.drawing.name)!.slice(1));
    expect(shown[0]).toBe(levels[0]);
    expect(shown[shown.length - 1]).toBe(levels[levels.length - 1]);
    expect(drawingArea('portrait').h).toBeGreaterThan(0);
  });
});

describe('in-riser equipment on the drawings (D76)', () => {
  it('draws a valve and meter set as a box on each of its floors, with its own plan, and leaves it out of the slab opening', () => {
    const b = bench('B2');
    b.riser.services.push({ id: 'VMS', type: 'valve-meter-set', width: 400, depth: 250, height: 900, mountHeight: 300, parent: 'CHW-F', onLevels: ['L02', 'L03'] });
    const run = runProject(b.project, builtIn, library);
    const res = run.risers[0]!;
    expect(res.services.find((p) => p.id === 'VMS')!.levels).toEqual(['L02', 'L03']);
    for (const o of res.openings) expect(o.services).not.toContain('VMS');
    const plans = planSheets({ project: b.project, riser: b.riser, res, library });
    expect(plans.filter((s) => s.drawing.markups.some((m) => m.label === 'VMS' && m.layer.startsWith('svc-')))).toHaveLength(1);
    const boxes = sectionSheets({ project: b.project, riser: b.riser, res, library }).flatMap((s) => s.drawing.markups.filter((m) => m.label === 'VMS' && m.layer.startsWith('svc-')));
    expect(boxes.map((m) => m.key.split('@').pop())).toEqual(['L02', 'L03']);
    // Room above the valves (VAL-02 for a DN that is above VAL-01's limit) drawn as a zone.
    expect(sectionSheets({ project: b.project, riser: b.riser, res, library }).some((s) => s.drawing.markups.some((m) => m.label === 'VMS' && m.layer === 'zone-valves'))).toBe(true);
    const l2 = b.project.levels.find((l) => l.id === 'L02')!;
    const box = boxes[0]!.shape;
    expect(box.type === 'rect' && box.y).toBe(l2.ffl + 300);
    expect(box.type === 'rect' && box.h).toBe(900);
  });
});

describe('Bluebeam PDF', () => {
  it('makes plans, sections, the schedule and the checks, with services and zones as markups on layers', async () => {
    const b = bench('B2');
    const doc = await PDFDocument.load(await drawingsPdf(b.input));
    const sheets = [...planSheets({ ...b, library }), ...sectionSheets({ ...b, library })];
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(sheets.length + 2);
    expect(doc.getSubject()).toBe(DESIGN_AID_NOTE);

    // Layers (optional content), the spare capacity layer off to start with.
    const oc = doc.catalog.lookup(PDFName.of('OCProperties'), PDFDict);
    const names = oc.lookup(PDFName.of('OCGs'), PDFArray).asArray().map((r) => text((doc.context.lookup(r) as PDFDict).get(PDFName.of('Name'))));
    expect(names).toEqual(expect.arrayContaining(['Walls and slabs', 'Services - ductwork', 'Services - electrical', 'Zones - walk-in working space', 'Zones - fire dampers']));
    expect(oc.lookup(PDFName.of('D'), PDFDict).lookup(PDFName.of('OFF'), PDFArray).size()).toBe(2); // spare capacity, and the copy without markups (D98)

    // First page: the plan, one markup per service and zone, each on a layer, with a unique name.
    const page = doc.getPage(0);
    const annots = page.node.Annots()!.asArray().map((r) => doc.context.lookup(r) as PDFDict);
    const subj = annots.map((a) => text(a.get(PDFName.of('Subj'))));
    expect(subj).toEqual(expect.arrayContaining(['Supply air duct', 'Rising busbar', 'Walk-in working space']));
    for (const a of annots) {
      expect(['/Square', '/Circle', '/Polygon', '/Line']).toContain(String(a.get(PDFName.of('Subtype'))));
      expect(a.get(PDFName.of('OC'))).toBeDefined();
      expect(a.get(PDFName.of('AP'))).toBeDefined();
    }
    const sa = annots.find((a) => text(a.get(PDFName.of('Contents'))).startsWith('SA - '))!;
    expect(text(sa.get(PDFName.of('Contents')))).toContain('1000 x 500');
    const all = doc.getPages().flatMap((p) => (p.node.Annots()?.asArray() ?? []).map((r) => text((doc.context.lookup(r) as PDFDict).get(PDFName.of('NM')))));
    expect(new Set(all).size).toBe(all.length);

    // Scale for Bluebeam's measure tools: 1:50 means 1 pt on paper is 50 x 25.4 / 72 mm.
    const vp = (page.node.lookup(PDFName.of('VP'), PDFArray).lookup(0) as PDFDict).lookup(PDFName.of('Measure'), PDFDict);
    const x = (vp.lookup(PDFName.of('X'), PDFArray).lookup(0) as PDFDict).get(PDFName.of('C'))!.toString();
    expect(Number(x)).toBeCloseTo((50 * 25.4) / 72, 3);
  });

  it('walls and dimensions are markups too; dimensions are Bluebeam length measurements (D98)', async () => {
    const b = bench('B1');
    const doc = await PDFDocument.load(await drawingsPdf(b.input));
    const annots = doc.getPage(0).node.Annots()!.asArray().map((r) => doc.context.lookup(r) as PDFDict);
    const subj = annots.map((a) => text(a.get(PDFName.of('Subj'))));
    expect(subj).toEqual(expect.arrayContaining(['Riser walls', 'Riser internal size', 'Gap - meets recommended']));
    const lines = annots.filter((a) => String(a.get(PDFName.of('Subtype'))) === '/Line');
    expect(lines.length).toBeGreaterThan(5);
    for (const l of lines) {
      expect(String(l.get(PDFName.of('IT')))).toBe('/LineDimension');
      expect(l.lookup(PDFName.of('Measure'), PDFDict).get(PDFName.of('Subtype'))!.toString()).toBe('/RL');
    }
    // The copy of the drawing in the page is on its own layer, switched off.
    const oc = doc.catalog.lookup(PDFName.of('OCProperties'), PDFDict);
    const off = oc.lookup(PDFName.of('D'), PDFDict).lookup(PDFName.of('OFF'), PDFArray).asArray().map((r) => text((doc.context.lookup(r) as PDFDict).get(PDFName.of('Name'))));
    expect(off).toContain('Drawing copy without markups (switch on if markups are hidden)');
  });

  it('adds sections looking at each side wall when services are on them', async () => {
    const b = bench('B2');
    b.riser.arrangement = 'sides';
    const run = runProject(b.project, builtIn, library);
    const res = run.risers[0]!;
    expect(res.services.some((p) => p.wall !== 'back')).toBe(true);
    const names = sectionSheets({ project: b.project, riser: b.riser, res, library }).map((s) => s.drawing.name);
    for (const look of ['back', 'left', 'right']) expect(names.some((n) => n.includes(`${look} wall`))).toBe(true);
    const doc = await PDFDocument.load(await drawingsPdf({ ...b.input, run }));
    expect(doc.getPageCount()).toBeGreaterThan(names.length);
  });

  it('copes with text Helvetica cannot show', async () => {
    const b = bench('B1');
    b.riser.services[0]!.notes = 'Spare ≥ 10% 🔒 → see note';
    b.project.details.name = 'Café ≤ test';
    const run = runProject(b.project, builtIn, library);
    const doc = await PDFDocument.load(await drawingsPdf({ ...b.input, run }));
    expect(doc.getPageCount()).toBeGreaterThan(2);
  });
});

describe('DXF', () => {
  it('writes DXF 2007 in millimetres with layers per discipline and zone type, and the design-aid note on every sheet', () => {
    const b = bench('B2');
    const dxf = drawingsDxf(b.input);
    expect(dxf).toContain('AC1021');
    expect(dxf).toMatch(/\$INSUNITS\r?\n\s*70\r?\n\s*4\r?\n/);
    for (const layer of ['RT-WALLS', 'M-SVC-DUCTWORK', 'M-SVC-PIPEWORK', 'M-SVC-REFRIGERANT', 'E-SVC-ELECTRICAL', 'E-SVC-CONTAINMENT', 'Z-WALK-IN', 'Z-DAMPER', 'Z-SLAB-OPENING']) expect(dxf).toContain(`\n${layer}\n`);
    const sheets = [...planSheets({ ...b, library }), ...sectionSheets({ ...b, library })];
    expect(dxf.split(DESIGN_AID_NOTE).length - 1).toBe(sheets.length);
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
  });
});
