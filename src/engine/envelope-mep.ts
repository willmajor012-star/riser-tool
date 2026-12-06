/**
 * Envelopes for electrical, containment and refrigerant services (SPEC 6.1).
 *
 * Busbar: size from the busbar table by rating (CAP-03), or entered.
 * Cable tray / ladder: width entered, flange from the Electrical data table
 * (ELE-04 tray envelope), cables standing proud if entered.
 * Trunking, distribution boards and in-riser equipment: width x depth entered.
 * VRF: each system's pipes insulated separately (REF-01, REF-03), laid in one
 * layer on a tray sized by REF-06 to REF-08 (two layers only if a chosen tray is
 * too narrow, REF-09).
 */
import type { RefrigerantSystem, Service } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import { Builder, classesFor, fmt } from './envelope-base.ts';
import { half, twice } from './num.ts';
import type { Envelope, EnvelopePart, ServiceFacts, ServiceType } from './types.ts';

export const BUSBAR_TABLE = 'busbar_abb';
export const TRAY_FLANGE = 'tray_flange_tn1092_t38';

function finish(s: Service, type: ServiceType, ctx: EngineContext, b: Builder, body: { w: number; d: number }, outer: { w: number; d: number }, facts: Partial<ServiceFacts>, extra: Partial<Envelope> = {}): Envelope {
  return {
    serviceId: s.id,
    form: type.form,
    round: false,
    body,
    outer,
    facts: { service: s, type, classes: classesFor(type, undefined, ctx), insulation: 0, ...(type.atLevel ? { atLevel: true } : {}), ...facts },
    why: b.why,
    sources: b.sources,
    ruleIds: [...b.ruleIds],
    missing: b.missing,
    errors: b.errors,
    ...extra,
  };
}

/** Flange height of a steel cable tray of this width (the row for the width, or the next wider). */
export function trayFlange(width: number, ruleId: string, ctx: EngineContext, b: Builder): number | null {
  const R = ctx.rules;
  const row = R.findRowAtLeast(TRAY_FLANGE, 'width_mm', width);
  if (row < 0) {
    b.use(ruleId);
    b.missing.push({ ruleId, what: `flange height of a ${fmt(width)} wide tray (wider than the Electrical data table)` });
    return null;
  }
  const w = R.cell(ruleId, TRAY_FLANGE, row, 'width_mm')!;
  const f = R.cell(ruleId, TRAY_FLANGE, row, 'flange_mm');
  if (!f) {
    b.missing.push({ ruleId, what: `flange height of a ${fmt(w.value)} tray (blank in the Electrical data table)` });
    return null;
  }
  b.use(ruleId, w.source, f.source);
  b.why.push(`Tray flange ${fmt(f.value)} (Electrical data, ${fmt(w.value)} tray${w.value === width ? '' : `, next size up from ${fmt(width)}`}; ${ruleId}).`);
  return f.value;
}

function busbar(s: Service, type: ServiceType, ctx: EngineContext): Envelope {
  const R = ctx.rules;
  const b = new Builder();
  const mounting = s.mounting ?? 'flat';
  let along = 0;
  let deep = 0;
  if (s.width && s.depth) {
    along = s.width;
    deep = s.depth;
    b.input(s, 'width', along);
    b.input(s, 'depth', deep);
    b.why.push(`Busbar ${fmt(along)} along the wall x ${fmt(deep)} deep (entered).`);
  } else if (s.rating) {
    b.input(s, 'rating', s.rating);
    const row = R.findRowAtLeast(BUSBAR_TABLE, 'rating_a', s.rating);
    if (row < 0) {
      b.use('CAP-03');
      b.missing.push({ ruleId: 'CAP-03', what: `busbar size for ${fmt(s.rating)} A (larger than the busbar table)` });
      b.why.push(`Busbar: ${fmt(s.rating)} A is beyond the busbar table, so CAP-03 needs a value (or enter the size).`);
    } else {
      const a = R.cell('CAP-03', BUSBAR_TABLE, row, 'rating_a')!;
      const w = R.cell('CAP-03', BUSBAR_TABLE, row, 'width_mm');
      const h = R.cell('CAP-03', BUSBAR_TABLE, row, 'height_mm');
      if (!w || !h) b.missing.push({ ruleId: 'CAP-03', what: `busbar size for ${fmt(a.value)} A (blank in the busbar table)` });
      else {
        b.use('CAP-03', a.source, w.source, h.source);
        const big = Math.max(w.value, h.value);
        const small = Math.min(w.value, h.value);
        [along, deep] = mounting === 'flat' ? [big, small] : [small, big];
        b.why.push(`Busbar ${fmt(a.value)} A${a.value === s.rating ? '' : ` (next rating up from ${fmt(s.rating)} A)`}: ${fmt(w.value)} x ${fmt(h.value)} (busbar table, CAP-03), mounted ${mounting === 'flat' ? 'flat: wide face to the wall' : 'edgewise: narrow face to the wall'}.`);
      }
    }
  } else {
    b.errors.push('Enter the busbar rating (A), or its width and depth.');
  }
  const size = { w: along, d: deep };
  return finish(s, type, ctx, b, size, size, { mounting });
}

function containment(s: Service, type: ServiceType, ctx: EngineContext): Envelope {
  const b = new Builder();
  const W = s.width ?? 0;
  const noun = type.form === 'panel' ? 'board' : type.form === 'equipment' ? 'item' : type.form;
  if (!(W > 0)) b.errors.push(`Enter the ${noun} width (along the wall).`);
  else b.input(s, 'width', W);
  let body = { w: W, d: 0 };
  let outer = body;
  if (type.form === 'tray') {
    const flange = W > 0 ? trayFlange(W, 'ELE-04', ctx, b) : null;
    const f = flange ?? 0;
    const cables = s.cableDepth ?? 0;
    if (cables) b.input(s, 'cableDepth', cables);
    body = { w: W, d: f };
    outer = { w: W, d: Math.max(f, cables) };
    b.why.push(cables > f ? `Cables stand ${fmt(cables)} proud of the tray (entered), more than the flange.` : `Depth taken as the flange height${cables ? '' : ' (enter the cable depth if cables stand proud of the flange)'}.`);
  } else {
    const D = s.depth ?? 0;
    if (!(D > 0)) b.errors.push(type.form === 'ladder' ? 'Enter the ladder side-rail depth (or the cable depth, if more).' : `Enter the ${noun} depth.`);
    else b.input(s, 'depth', D);
    const cables = type.form === 'ladder' ? (s.cableDepth ?? 0) : 0;
    if (cables) b.input(s, 'cableDepth', cables);
    body = { w: W, d: D };
    outer = { w: W, d: Math.max(D, cables) };
    b.why.push(`${type.name} ${fmt(W)} x ${fmt(outer.d)}.`);
  }
  const doorLeaf = type.form === 'panel' ? (s.doorWidth ?? W) : undefined;
  if (type.form === 'panel' && s.doorWidth) b.input(s, 'doorWidth', s.doorWidth);
  if (type.atLevel) {
    if (s.height) b.input(s, 'height', s.height);
    b.why.push(`On the floor of each level it is on${s.mountHeight ? `, ${fmt(s.mountHeight)} above the floor` : ''}${s.height ? `, ${fmt(s.height)} high` : ' (enter its height to draw it to size in the section)'}; it does not pass through the slab (decision D76).`);
  }
  return finish(s, type, ctx, b, body, outer, { doorLeaf });
}

export function electricalEnvelope(s: Service, type: ServiceType, ctx: EngineContext): Envelope {
  const e = type.form === 'busbar' ? busbar(s, type, ctx) : containment(s, type, ctx);
  e.why.push(`Overall envelope ${fmt(e.outer.w)} x ${fmt(e.outer.d)} (GEN-05).`);
  return e;
}

// ---------------------------------------------------------------------------
// VRF
// ---------------------------------------------------------------------------

interface Pipe {
  label: string;
  od: number;
  ins: number;
  dia: number;
}

function systemPipes(sys: RefrigerantSystem, i: number, b: Builder): { label: string; od: number }[] {
  const name = sys.name || `system ${i + 1}`;
  const list: [string, number | undefined][] = sys.kind === 'heat-recovery' ? [['liquid', sys.liquid], ['suction gas', sys.gas], ['HP/LP gas', sys.hpGas]] : [['liquid', sys.liquid], ['gas', sys.gas]];
  const out: { label: string; od: number }[] = [];
  for (const [what, od] of list) {
    if (!(od && od > 0)) b.errors.push(`${name}: enter the ${what} pipe OD (REF-04: ${sys.kind === 'heat-recovery' ? 'heat recovery has three pipes' : 'heat pump has two pipes'}).`);
    else out.push({ label: `${name} ${what}`, od });
  }
  return out;
}

function vrfInsulation(s: Service, od: number, liquid: boolean, ctx: EngineContext, b: Builder): number {
  const mode = s.insulation?.mode ?? 'default';
  if (mode === 'none') return 0;
  if (mode === 'thickness') return s.insulation?.thickness ?? 0;
  const R = ctx.rules;
  const max = R.param('REF-03', 'liquid_small_od_max');
  const small = R.param('REF-03', 'liquid_small_thickness');
  if (liquid && max && small && od <= max.value) {
    b.use('REF-03', max.source, small.source);
    return small.value;
  }
  const req = R.requirement('REF-03');
  b.use('REF-03', ...req.sources.filter((x) => x.kind === 'rule' && x.field === 'recommended'));
  if (req.rec === null || req.needsValue) b.missing.push({ ruleId: 'REF-03', what: 'refrigerant insulation thickness' });
  return req.rec ?? 0;
}

/** Width a single layer needs: insulated pipes + gaps between them + an edge margin each side (REF-06). */
export function vrfTrayNeed(dias: number[], gap: number, edge: number): number {
  return dias.reduce((a, d) => a + d, 0) + gap * Math.max(0, dias.length - 1) + twice(edge);
}

export function vrfEnvelope(s: Service, type: ServiceType, ctx: EngineContext): Envelope {
  const R = ctx.rules;
  const b = new Builder();
  const systems = s.systems ?? [];
  if (!systems.length) b.errors.push('Add the VRF system(s) on this tray, with their pipe sizes.');
  const pipes: Pipe[] = [];
  systems.forEach((sys, i) =>
    systemPipes(sys, i, b).forEach((p) => {
      const ins = vrfInsulation(s, p.od, /liquid/.test(p.label), ctx, b);
      pipes.push({ ...p, ins, dia: p.od + twice(ins) });
    }),
  );
  const mode = s.insulation?.mode ?? 'default';
  if (pipes.length) {
    if (mode === 'thickness') b.input(s, 'insulation', s.insulation?.thickness ?? 0);
    b.use('REF-01');
    b.why.push(`${pipes.length} pipes, each insulated separately (REF-01): ${pipes.map((p) => `${p.label} ${fmt(p.od)} + 2 x ${fmt(p.ins)}`).join('; ')}${mode === 'default' ? ' (REF-03)' : ''}.`);
  }
  const gapReq = R.requirement('REF-07');
  const edgeReq = R.requirement('REF-08');
  const gap = gapReq.rec ?? 0;
  const edge = edgeReq.rec ?? 0;
  b.use('REF-07', ...gapReq.sources.filter((x) => x.kind === 'rule' && x.field === 'recommended'));
  b.use('REF-08', ...edgeReq.sources.filter((x) => x.kind === 'rule' && x.field === 'recommended'));
  if (gapReq.rec === null) b.missing.push({ ruleId: 'REF-07', what: 'gap between insulated refrigerant pipes' });
  if (edgeReq.rec === null) b.missing.push({ ruleId: 'REF-08', what: 'edge margin on the refrigerant tray' });
  const dias = pipes.map((p) => p.dia);
  const need = vrfTrayNeed(dias, gap, edge);
  const needPrac = vrfTrayNeed(dias, gapReq.prac ?? gap, edgeReq.prac ?? edge);
  b.use('REF-06');

  let width = 0;
  if (s.trayWidth) {
    width = s.trayWidth;
    b.input(s, 'trayWidth', width);
    b.why.push(`Tray ${fmt(width)} wide (entered); one layer needs ${fmt(need)} at recommended gaps (REF-06).`);
  } else if (pipes.length) {
    const row = R.findRowAtLeast(TRAY_FLANGE, 'width_mm', need);
    const w = row >= 0 ? R.cell('REF-08', TRAY_FLANGE, row, 'width_mm') : null;
    if (w) {
      width = w.value;
      b.use('REF-08', w.source);
      b.why.push(`Tray width: one layer needs ${fmt(need)} = pipes + ${fmt(gap)} between pipes (REF-07) + ${fmt(edge)} each edge (REF-08) (REF-06); next standard tray ${fmt(width)} (Electrical data).`);
    } else {
      width = need;
      b.why.push(`Tray width: one layer needs ${fmt(need)} (REF-06), wider than the largest tray in the Electrical data table: split the systems across two trays.`);
    }
  }
  // Single layer where it fits (at practical gaps if it must); otherwise two layers (REF-09).
  const squeezed = width < need && width >= needPrac;
  const layers = !pipes.length || width >= needPrac ? 1 : twice(1);
  const g = squeezed || layers > 1 ? (gapReq.prac ?? gap) : gap;
  const ed = squeezed || layers > 1 ? (edgeReq.prac ?? edge) : edge;
  const rows: Pipe[][] = layers === 1 ? [pipes] : [pipes.slice(0, Math.ceil(half(pipes.length))), pipes.slice(Math.ceil(half(pipes.length)))];
  const flange = width ? (trayFlange(width, 'REF-08', ctx, b) ?? 0) : 0;
  const rowDepth = rows.map((r) => Math.max(0, ...r.map((p) => p.dia)));
  const depth = Math.max(flange, rowDepth.reduce((a, d) => a + d, 0) + g * (rows.length - 1));
  const parts: EnvelopePart[] = [];
  let y = -half(depth);
  rows.forEach((r, ri) => {
    let x = -half(width) + ed;
    for (const p of r) {
      parts.push({ label: p.label, dx: x + half(p.dia), dy: y + half(p.dia), od: p.od, insulated: p.dia });
      x += p.dia + g;
    }
    y += rowDepth[ri]! + g;
  });
  if (layers > 1) b.why.push(`The ${fmt(width)} tray is too narrow for one layer even at practical gaps (${fmt(needPrac)}): pipes stacked in two layers (REF-09).`);
  b.why.push(`Overall envelope ${fmt(width)} x ${fmt(depth)}: tray, ${layers === 1 ? 'one layer' : 'two layers'} of insulated pipes (GEN-05).`);
  const classes = classesFor(type, type.material, ctx);
  const flammable = systems.filter((x) => /^A2L$|^A3$/.test(ctx.library.refrigerants?.classes[x.refrigerant ?? ''] ?? '')).map((x) => `${x.name} (${x.refrigerant})`);
  if (flammable.length) classes.push('refrigerant-a2l');
  const ins = Math.max(0, ...pipes.map((p) => p.ins));
  const facts: Partial<ServiceFacts> = { classes, insulation: ins, material: 'copper', vrf: { pipes: pipes.map((p) => ({ label: p.label, od: p.od, insulated: p.dia })), edge: ed, layers, flammable } };
  return finish(s, type, ctx, b, { w: width, d: flange }, { w: width, d: depth }, facts, { parts });
}
