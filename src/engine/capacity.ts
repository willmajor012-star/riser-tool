/**
 * Capacity to size (SPEC 6.9, decisions D69-D70).
 *
 * Ducts (CAP-01): airflow in m3/s. With no size entered, the duct is sized at
 * the recommended velocity to the standard sizes in the rulebook (BS EN 1505
 * sides, BS EN 1506 diameters), long side no more than max_aspect times the
 * short side; the size at the practical velocity is reported too. With a size
 * entered as well, the velocity is checked against CAP-01 instead.
 *
 * Water pipes (CAP-02): flow in l/s. With no size entered, the smallest pipe in
 * the bore tables whose pressure drop is within the recommended Pa/m and whose
 * velocity is within the limit for its size; with a size entered, its pressure
 * drop and velocity are checked. Pressure drop is Darcy-Weisbach with the
 * Swamee-Jain friction factor, using the roughness and water properties in
 * CAP-02's parameters.
 *
 * Busbars (CAP-03) are sized from their rating in the envelope (busbar table).
 */
import type { Service } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import type { Sourced } from './rules-access.ts';
import { evaluate, worst } from './tiers.ts';
import type { CheckResult, Requirement, ValueSource } from './types.ts';

const M3_PER_L = 0.001; // not-a-rule: unit conversion (l to m3)
const MM2_PER_M2 = 1e6; // not-a-rule: unit conversion
const M_PER_MM = 0.001; // not-a-rule: unit conversion
const LAMINAR_RE = 2300; // not-a-rule: physics (laminar flow below this Reynolds number)
const LAMINAR_F = 64; // not-a-rule: physics (Hagen-Poiseuille friction factor 64 / Re)
const FOUR = 4; // not-a-rule: geometry (circle area = pi d^2 / 4)
const HALF = 0.5; // not-a-rule: physics (dynamic pressure = rho v^2 / 2)
/** Swamee-Jain explicit approximation to Colebrook-White: f = 0.25 / log10(k / 3.7D + 5.74 / Re^0.9)^2. */
const SJ = { a: 0.25, b: 3.7, c: 5.74, e: 0.9 }; // not-a-rule: published formula constants (Swamee and Jain, 1976)
const DP = 2; // not-a-rule: display, decimal places for m/s and l/s
const AREA_DP = 3; // not-a-rule: display, decimal places for m2

const round = (x: number, places = DP) => Number(x.toFixed(places));
const circle = (d: number) => (Math.PI * d * d) / FOUR;

export interface CapacityOutcome {
  /** Services with sizes filled in where they were sized from capacity. */
  services: Service[];
  results: CheckResult[];
  /** Size text by service ID, for services the tool sized. */
  sized: Record<string, string>;
}

function base(s: Service, levels: string[]): Pick<CheckResult, 'check' | 'services' | 'levels'> {
  return { check: 'capacity', services: [s.id], levels };
}

/** Velocity or pressure drop requirement compared exactly (not rounded to whole mm). */
function exact(r: Requirement): Requirement {
  return { ...r, exact: true };
}

// ---------------------------------------------------------------------------
// Ducts (CAP-01)
// ---------------------------------------------------------------------------

function tableValues(ctx: EngineContext, ruleId: string, table: string, column: string): Sourced[] {
  const R = ctx.rules;
  if (!R.book.tables.has(table)) return [];
  return R.table(table).rows.flatMap((_, i) => {
    const c = R.cell(ruleId, table, i, column);
    return c ? [c] : [];
  });
}

function sizeDuct(s: Service, area: number, ctx: EngineContext): { width?: number; depth?: number; diameter?: number; sources: ValueSource[] } | null {
  const R = ctx.rules;
  if ((s.shape ?? 'rect') === 'circular') {
    const d = tableValues(ctx, 'CAP-01', 'duct_circular_sizes_en1506', 'diameter_mm')
      .sort((a, b) => a.value - b.value)
      .find((x) => circle(x.value) >= area);
    return d ? { diameter: d.value, sources: [d.source] } : null;
  }
  const sides = tableValues(ctx, 'CAP-01', 'duct_rect_sizes_en1505', 'side_mm');
  const aspect = R.param('CAP-01', 'max_aspect');
  const ok = (w: number, d: number) => w * d >= area && (!aspect || Math.max(w, d) / Math.min(w, d) <= aspect.value);
  const extra = aspect ? [aspect.source] : [];
  if (s.width) {
    const d = sides.filter((x) => ok(s.width!, x.value)).sort((a, b) => a.value - b.value)[0];
    return d ? { width: s.width, depth: d.value, sources: [d.source, ...extra] } : null;
  }
  if (s.depth) {
    const w = sides.filter((x) => ok(x.value, s.depth!)).sort((a, b) => a.value - b.value)[0];
    return w ? { width: w.value, depth: s.depth, sources: [w.source, ...extra] } : null;
  }
  // Neither side given: the smallest area, then the squarest; the long side along the wall.
  let best: { w: Sourced; d: Sourced } | undefined;
  for (const w of sides) {
    for (const d of sides) {
      if (d.value > w.value || !ok(w.value, d.value)) continue;
      const a = w.value * d.value;
      const ba = best ? best.w.value * best.d.value : Infinity;
      if (a < ba || (a === ba && best && w.value / d.value < best.w.value / best.d.value)) best = { w, d };
    }
  }
  return best ? { width: best.w.value, depth: best.d.value, sources: [best.w.source, best.d.source, ...extra] } : null;
}

const ductText = (x: { width?: number; depth?: number; diameter?: number }) => (x.diameter ? `${x.diameter} dia` : `${x.width} x ${x.depth}`);

function ductCapacity(s: Service, levels: string[], ctx: EngineContext): { service: Service; result: CheckResult; sized?: string } {
  const R = ctx.rules;
  const q = s.airflow!;
  const req = R.requirement('CAP-01', 'Duct velocity in riser mains (CAP-01)');
  const shape = s.shape ?? 'rect';
  const given = shape === 'circular' ? !!s.diameter : !!(s.width && s.depth);
  const b = base(s, levels);
  if (shape === 'flat-oval') {
    return { service: s, result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${q} m3/s - flat oval ducts aren't sized from airflow; enter the size`, unit: '-', tier: 'info', ruleIds: ['CAP-01'], sources: [], why: ['Sizing from airflow covers rectangular and circular ducts.'] } };
  }
  if (given) {
    const area = shape === 'circular' ? circle(s.diameter!) : s.width! * s.depth!;
    const v = q / (area / MM2_PER_M2);
    const ev = evaluate(v, [exact(req)]);
    return { service: s, result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${q} m3/s in ${ductText(s)} - ${round(v)} m/s`, achieved: round(v), ...ev, unit: 'm/s', why: [`Velocity = airflow / duct area = ${q} / ${round(area / MM2_PER_M2, AREA_DP)} m2.`, ...ev.why] } };
  }
  if (req.rec === null) {
    return { service: s, result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${q} m3/s - can't size: CAP-01 needs a value`, unit: '-', tier: 'needs-value', ruleIds: ['CAP-01'], sources: [], why: [] } };
  }
  const recSize = sizeDuct(s, (q / req.rec) * MM2_PER_M2, ctx);
  const pracSize = req.prac ? sizeDuct(s, (q / req.prac) * MM2_PER_M2, ctx) : null;
  const vSources = req.sources;
  if (!recSize) {
    return {
      service: s,
      result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${q} m3/s is more than one duct of the sizes in the rulebook carries at ${req.rec} m/s - enter the size or split it`, unit: '-', tier: 'red', ruleIds: ['CAP-01'], sources: vSources, why: ['No size in the Duct data size tables (within the aspect ratio limit) gives enough area.'] },
    };
  }
  const sized: Service = { ...s, ...('diameter' in recSize && recSize.diameter ? { diameter: recSize.diameter } : { width: recSize.width, depth: recSize.depth }) };
  const text = ductText(recSize);
  return {
    service: sized,
    sized: text,
    result: {
      ...b,
      key: `cap:${s.id}`,
      title: `${s.id}: ${q} m3/s at ${req.rec} m/s - sized ${text}${pracSize && ductText(pracSize) !== text ? ` (at the practical ${req.prac} m/s: ${ductText(pracSize)})` : ''}`,
      unit: '-',
      tier: 'info',
      ruleIds: ['CAP-01'],
      sources: [...vSources, ...recSize.sources],
      note: pracSize && ductText(pracSize) !== text ? R.get('CAP-01').rule.note : undefined,
      why: [
        `Area needed = ${q} m3/s / ${req.rec} m/s (CAP-01 recommended) = ${round(q / req.rec, AREA_DP)} m2.`,
        shape === 'circular' ? 'Smallest BS EN 1506 diameter with that area (Duct data).' : 'Smallest BS EN 1505 size with that area, long side no more than max_aspect x the short side (CAP-01), long side along the wall (Duct data).',
        'Enter a size as well to check its velocity instead.',
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// Water pipes (CAP-02)
// ---------------------------------------------------------------------------

interface Bore {
  /** DN for steel, OD for copper. */
  nominal: number;
  /** Outside diameter, mm. */
  od: number;
  bore: number;
  sources: ValueSource[];
}

function bores(material: string, ctx: EngineContext): Bore[] {
  const R = ctx.rules;
  const read = (table: string, key: string) =>
    R.book.tables.has(table)
      ? R.table(table).rows.flatMap((_, i) => {
          const n = R.cell('CAP-02', table, i, key);
          const od = R.cell('CAP-02', table, i, 'od_mm');
          const w = R.cell('CAP-02', table, i, 'wall_mm');
          return n && od && w ? [{ nominal: n.value, od: od.value, bore: od.value - w.value - w.value, sources: [od.source, w.source] }] : [];
        })
      : [];
  if (material === 'steel') return read('steel_pipe_wall_en10255', 'dn');
  if (material === 'copper') return read('copper_wall_en1057', 'od_mm');
  return [];
}

interface Hydraulics {
  velocity: number;
  dp: number;
  sources: ValueSource[];
}

function hydraulics(flowLs: number, boreMm: number, material: string, ctx: EngineContext): Hydraulics | null {
  const R = ctx.rules;
  const k = R.param('CAP-02', material === 'copper' ? 'roughness_copper' : 'roughness_steel');
  const nu = R.param('CAP-02', 'water_viscosity');
  const rho = R.param('CAP-02', 'water_density');
  if (!k || !nu || !rho) return null;
  const q = flowLs * M3_PER_L;
  const d = boreMm * M_PER_MM;
  const v = q / circle(d);
  const re = (v * d) / (nu.value / MM2_PER_M2);
  const f = re < LAMINAR_RE ? LAMINAR_F / re : SJ.a / Math.log10((k.value * M_PER_MM) / (SJ.b * d) + SJ.c / re ** SJ.e) ** 2; // not-a-rule: square in the published formula
  const dp = (f / d) * rho.value * v * v * HALF;
  return { velocity: v, dp, sources: [k.source, nu.source, rho.source] };
}

function velocityLimit(nominal: number, ctx: EngineContext): Sourced | null {
  const R = ctx.rules;
  const t = R.param('CAP-02', 'size_threshold');
  if (!t) return null;
  return R.param('CAP-02', nominal <= t.value ? 'velocity_small' : 'velocity_large');
}

function pipeCapacity(s: Service, material: string, levels: string[], ctx: EngineContext): { service: Service; result: CheckResult; sized?: string } {
  const R = ctx.rules;
  const flow = s.flow!;
  const b = base(s, levels);
  const label = (n: number) => (material === 'copper' ? `${n} mm copper` : `DN${n}`);
  const table = bores(material, ctx);
  if (!table.length) {
    return { service: s, result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${flow} l/s - sizing from flow covers steel and copper pipes; enter the size`, unit: '-', tier: 'info', ruleIds: ['CAP-02'], sources: [], why: ['The rulebook has bore tables for steel (BS EN 10255) and copper (BS EN 1057) only.'] } };
  }
  const req = R.requirement('CAP-02', 'Pressure drop (CAP-02)');
  // A size you give is checked, not replaced: copper by OD, steel by DN, or steel by the OD you entered (the plan draws that OD).
  const odOnly = material !== 'copper' && s.dn == null && s.od !== undefined;
  const nominalGiven = material === 'copper' ? s.od : (s.dn ?? undefined);
  if (nominalGiven !== undefined || odOnly) {
    const tol = 0.5; // not-a-rule: matching an entered OD to the table, mm
    const row = odOnly ? table.find((x) => Math.abs(x.od - s.od!) <= tol) : table.find((x) => x.nominal === nominalGiven);
    const given = odOnly ? `${s.od} mm OD` : label(nominalGiven!);
    if (!row) {
      return { service: s, result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${flow} l/s in ${given} - not checked: no bore for this size in the Pipe data wall tables`, unit: '-', tier: 'info', ruleIds: ['CAP-02'], sources: [], why: [] } };
    }
    const h = hydraulics(flow, row.bore, material, ctx);
    const lim = velocityLimit(row.nominal, ctx);
    if (!h || !lim) {
      return { service: s, result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${flow} l/s - not checked: CAP-02 needs its parameters`, unit: '-', tier: 'needs-value', ruleIds: ['CAP-02'], sources: [], why: [] } };
    }
    const vReq = exact(R.custom('CAP-02', lim.value, lim.value, [lim.source], `Water velocity in ${label(row.nominal)} (CAP-02)`));
    const ev = evaluate(h.dp, [exact(req)]);
    const evV = evaluate(h.velocity, [vReq]);
    return {
      service: s,
      result: {
        ...b,
        key: `cap:${s.id}`,
        title: `${s.id}: ${flow} l/s in ${label(row.nominal)} - ${Math.round(h.dp)} Pa/m, ${round(h.velocity)} m/s`,
        achieved: Math.round(h.dp),
        ...ev,
        tier: worst([ev.tier, evV.tier]),
        note: [ev.note, evV.note].filter(Boolean).join(' ') || undefined,
        ruleIds: ['CAP-02'],
        sources: [...ev.sources, ...evV.sources, ...h.sources, ...row.sources],
        unit: 'Pa/m',
        why: [`Bore ${round(row.bore, 1)} mm (Pipe data wall table); Darcy-Weisbach with roughness and water properties from CAP-02.`, ...ev.why, ...evV.why],
      },
    };
  }
  if (req.rec === null) {
    return { service: s, result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${flow} l/s - can't size: CAP-02 needs a value`, unit: '-', tier: 'needs-value', ruleIds: ['CAP-02'], sources: [], why: [] } };
  }
  const pick = (limit: number) =>
    [...table]
      .sort((a, x) => a.bore - x.bore)
      .find((row) => {
        const h = hydraulics(flow, row.bore, material, ctx);
        const lim = velocityLimit(row.nominal, ctx);
        return !!h && !!lim && h.dp <= limit && h.velocity <= lim.value;
      });
  const recRow = pick(req.rec);
  const pracRow = req.prac !== null ? pick(req.prac) : undefined;
  if (!recRow) {
    return { service: s, result: { ...b, key: `cap:${s.id}`, title: `${s.id}: ${flow} l/s is more than the largest pipe in the Pipe data wall tables carries at ${req.rec} Pa/m - enter the size`, unit: '-', tier: 'red', ruleIds: ['CAP-02'], sources: req.sources, why: [] } };
  }
  const h = hydraulics(flow, recRow.bore, material, ctx)!;
  const lim = velocityLimit(recRow.nominal, ctx)!;
  const sized: Service = material === 'copper' ? { ...s, od: recRow.nominal } : { ...s, dn: recRow.nominal };
  const text = label(recRow.nominal);
  const squeezed = pracRow && pracRow.nominal !== recRow.nominal;
  return {
    service: sized,
    sized: text,
    result: {
      ...b,
      key: `cap:${s.id}`,
      title: `${s.id}: ${flow} l/s - sized ${text} (${Math.round(h.dp)} Pa/m, ${round(h.velocity)} m/s)${squeezed ? ` (at the practical ${req.prac} Pa/m: ${label(pracRow.nominal)})` : ''}`,
      unit: '-',
      tier: 'info',
      ruleIds: ['CAP-02'],
      sources: [...req.sources, lim.source, ...h.sources, ...recRow.sources],
      note: squeezed ? R.get('CAP-02').rule.note : undefined,
      why: [
        `Smallest pipe in the Pipe data wall table with a pressure drop up to ${req.rec} Pa/m (CAP-02 recommended) and a velocity up to ${lim.value} m/s (CAP-02, for its size).`,
        'Pressure drop by Darcy-Weisbach on the bore, with the roughness and water properties in CAP-02.',
        'Enter a size as well to check its pressure drop and velocity instead.',
      ],
    },
  };
}

/** Size services from airflow or flow where they carry one (decisions D69-D70). */
export function applyCapacity(services: Service[], levelsOf: Map<string, string[]>, ctx: EngineContext): CapacityOutcome {
  const out: CapacityOutcome = { services: [], results: [], sized: {} };
  for (const s of services) {
    const type = ctx.types.get(s.type);
    const levels = levelsOf.get(s.id) ?? [];
    let r: { service: Service; result: CheckResult; sized?: string } | null = null;
    if (type?.capacity === 'air' && s.airflow && s.airflow > 0 && ctx.rules.isActive('CAP-01')) r = ductCapacity(s, levels, ctx);
    else if (type?.capacity === 'water' && s.flow && s.flow > 0 && ctx.rules.isActive('CAP-02')) r = pipeCapacity(s, s.material ?? type.material ?? 'other', levels, ctx);
    if (!r) {
      out.services.push(s);
      continue;
    }
    out.services.push(r.service);
    out.results.push(r.result);
    if (r.sized) out.sized[s.id] = r.sized;
  }
  return out;
}
