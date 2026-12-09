/**
 * Service envelopes (SPEC 6.1, GEN-05): overall size = size + insulation +
 * joint / flange projection, from the rulebook's rules and tables.
 *
 * Ducts: DUC-17 to DUC-19, DUC-21, DUC-25 and the Duct data tables.
 * Pipes: steel OD and flange OD from the Pipe data table, insulation from the
 * Insulation tab (PIP-11) or PIP-12, cast iron couplings PIP-14.
 */
import type { Service } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import { Builder, classesFor, fmt } from './envelope-base.ts';
import { electricalEnvelope, vrfEnvelope } from './envelope-mep.ts';
import { meets } from './rules-access.ts';
import { twice } from './num.ts';
import type { Envelope, ServiceFacts, ServiceType } from './types.ts';

const DUCT_JOINTS = 'duct_joints_hotchkiss';
const CIRCULAR_JOINTS = 'duct_circular_joints';
const STEEL_PIPE = 'steel_pipe';
const COPPER_OD = 'copper_od_mm';

/** Insulation thickness for a service: given, none, or the rulebook default for its type. */
export function insulationThickness(s: Service, type: ServiceType, ctx: EngineContext, b: Builder, od?: number, nominal?: number): number {
  const mode = s.insulation?.mode ?? 'default';
  if (mode === 'none') {
    b.why.push('Insulation: none.');
    return 0;
  }
  if (mode === 'thickness') {
    const t = s.insulation?.thickness;
    if (t === undefined || !(t >= 0)) {
      b.errors.push('Enter the insulation thickness, or set insulation to default or none.');
      return 0;
    }
    b.input(s, 'insulation', t);
    b.why.push(`Insulation: ${fmt(t)} (entered for this service).`);
    return t;
  }
  if (!type.insulated && mode !== 'insulated') {
    b.why.push(`Insulation: none (${type.name} is uninsulated unless you choose insulated or enter a thickness).`);
    return 0;
  }
  const src = type.insulation;
  if (!src) return 0;
  const R = ctx.rules;
  if ('rule' in src) {
    const req = R.requirement(src.rule);
    b.use(src.rule, ...req.sources);
    if (req.rec === null || req.needsValue) {
      b.missing.push({ ruleId: src.rule, what: `${type.name} insulation thickness` });
      b.why.push(`Insulation: ${src.rule} needs a value, so none is drawn yet.`);
      return req.rec ?? 0;
    }
    b.why.push(`Insulation: ${fmt(req.rec)} (${src.rule} recommended).`);
    return req.rec;
  }
  const via = src.cite ?? 'PIP-11';
  const t = R.table(src.table);
  if (src.key === 'od') {
    if (od === undefined) return 0;
    const keyCol = t.columns[0]!.key;
    const row = R.findRowAtLeast(src.table, keyCol, od);
    if (row < 0) {
      b.use(via);
      b.missing.push({ ruleId: via, what: `insulation for a ${fmt(od)} OD pipe (larger than the Insulation table)` });
      b.why.push(`Insulation: the Insulation table stops below ${fmt(od)} OD, so ${via} needs a value for this size.`);
      return 0;
    }
    const keyCell = R.cell(via, src.table, row, keyCol)!;
    const cells = src.columns.map((c) => R.cell(via, src.table, row, c));
    const vals = cells.filter((c) => c !== null);
    b.use(via, keyCell.source, ...vals.map((c) => c.source));
    if (vals.length < cells.length || !vals.length) {
      b.missing.push({ ruleId: via, what: `insulation for a ${fmt(od)} OD pipe (blank in the Insulation table)` });
      return 0;
    }
    const thickness = Math.max(...vals.map((c) => c.value));
    const labels = src.columns.map((c) => t.columns.find((x) => x.key === c)?.label ?? c);
    const rowNote = keyCell.value === od ? `OD ${fmt(od)} row` : `OD ${fmt(od)} is between table sizes, so the ${fmt(keyCell.value)} row (next larger)`;
    b.why.push(`Insulation: ${fmt(thickness)} from the Insulation tab (${via}), ${rowNote}, ${labels.length > 1 ? `larger of ${labels.join(' and ')}` : labels[0]}.`);
    return thickness;
  }
  // Nominal size bands (DHW table)
  const x = nominal ?? od;
  if (x === undefined) return 0;
  const keyCol = t.columns[0]!.key;
  const row = R.findRow(src.table, keyCol, x);
  if (row < 0) {
    b.use(via);
    b.missing.push({ ruleId: via, what: `insulation for a ${fmt(x)} pipe (outside the Insulation table)` });
    b.why.push(`Insulation: ${fmt(x)} is outside the ${t.title} table, so ${via} needs a value for this size.`);
    return 0;
  }
  const cells = src.columns.map((c) => R.cell(via, src.table, row, c));
  const vals = cells.filter((c) => c !== null);
  b.use(via, ...vals.map((c) => c.source));
  if (!vals.length) {
    b.missing.push({ ruleId: via, what: `insulation for a ${fmt(x)} pipe (blank in the Insulation table)` });
    return 0;
  }
  const thickness = Math.max(...vals.map((c) => c.value));
  b.why.push(`Insulation: ${fmt(thickness)} from the Insulation tab (${via}), size band ${R.text(src.table, row, keyCol)}, ${src.columns.map((c) => t.columns.find((y) => y.key === c)?.label ?? c).join(' / ')}.`);
  return thickness;
}

function ductEnvelope(s: Service, type: ServiceType, ctx: EngineContext): Envelope {
  const R = ctx.rules;
  const b = new Builder();
  const shape = s.shape ?? 'rect';
  let W = 0;
  let D = 0;
  if (shape === 'circular') {
    if (!(s.diameter! > 0)) b.errors.push('Enter the duct diameter.');
    else {
      W = D = s.diameter!;
      b.input(s, 'diameter', W);
    }
    b.why.push(`Circular duct ${fmt(W)} dia.`);
  } else {
    if (!(s.width! > 0 && s.depth! > 0)) b.errors.push('Enter the duct width (along the back wall) and depth.');
    else {
      W = s.width!;
      D = s.depth!;
      b.input(s, 'width', W);
      b.input(s, 'depth', D);
    }
    b.why.push(`${shape === 'flat-oval' ? 'Flat oval' : 'Rectangular'} duct ${fmt(W)} wide x ${fmt(D)} deep.`);
  }
  const damper = !!s.branches?.damper && (s.branches.at ?? 'every') !== 'none';
  if (s.board) return boardDuct(s, type, ctx, b, W, D, damper);
  const ins = insulationThickness(s, type, ctx, b);
  const method = ins > 0 ? (s.insulation?.method ?? type.insulationMethod ?? 'after-clad') : undefined;

  let projection = 0;
  let slip = false;
  let insOverJoint = ins;
  if (shape === 'flat-oval' && W > 0) {
    const major = Math.max(W, D);
    const c = R.condition('DUC-20', /flat oval/i);
    if (c && meets(c, major)) {
      const req = R.requirement('DUC-20');
      b.use('DUC-20', c.source, ...req.sources);
      projection = req.rec ?? 0;
      let line = `Joints: flat oval ${fmt(major)} wide ${c.op} ${fmt(c.value)}, so flanged: ${fmt(projection)} each side (DUC-20)`;
      const add = R.param('DUC-20', 'insulated_add');
      if (ins > 0 && add) {
        b.use('DUC-20', add.source);
        insOverJoint = add.value;
        line += `; insulated, so a further ${fmt(add.value)} each side (DUC-20)`;
      }
      b.why.push(`${line}.`);
    } else {
      slip = true;
      if (c) b.use('DUC-20', c.source);
      b.why.push(`Joints: flat oval up to ${c ? fmt(c.value) : 'the DUC-20 size'} wide: no flange allowance (DUC-20 applies over that).`);
    }
  } else if (shape === 'circular') {
    b.use('DUC-19');
    const row = R.findRow(CIRCULAR_JOINTS, 'diameter_mm', W);
    if (row < 0) {
      b.missing.push({ ruleId: 'DUC-19', what: `joint type for a ${fmt(W)} dia duct (not in the circular joints table)` });
      b.why.push(`Joints: ${fmt(W)} dia isn't in the Duct data circular joints table; no joint allowance added.`);
    } else if (/flange/i.test(R.text(CIRCULAR_JOINTS, row, 'projection'))) {
      const req = R.requirement('DUC-25');
      const smallMax = R.param('DUC-25', 'small_max_dia');
      const small = R.param('DUC-25', 'projection_small');
      if (smallMax && small && W <= smallMax.value) {
        b.use('DUC-25', smallMax.source, small.source);
        projection = small.value;
        b.why.push(`Joints: ${R.text(CIRCULAR_JOINTS, row, 'joint')} (DUC-19); ${fmt(W)} dia is up to ${fmt(smallMax.value)}, so the smaller flange: ${fmt(projection)} per side (DUC-25).`);
      } else {
        b.use('DUC-25', ...req.sources, ...(smallMax ? [smallMax.source] : []));
        if (req.rec === null || req.needsValue) b.missing.push({ ruleId: 'DUC-25', what: 'flange projection of flanged circular ducts' });
        projection = req.rec ?? 0;
        b.why.push(`Joints: ${R.text(CIRCULAR_JOINTS, row, 'joint')} (DUC-19); flange projection ${req.rec === null ? 'needs a value (DUC-25)' : `${fmt(projection)} per side (DUC-25)`}.`);
      }
    } else {
      b.why.push(`Joints: ${R.text(CIRCULAR_JOINTS, row, 'joint')} (DUC-19), no projection.`);
    }
  } else if (W > 0) {
    const shortest = Math.min(W, D);
    const longest = Math.max(W, D);
    const slipCond = R.condition('DUC-18', /shortest side/i);
    if (slipCond && meets(slipCond, shortest)) {
      slip = true;
      b.use('DUC-18', slipCond.source);
      b.why.push(`Joints: shortest side ${fmt(shortest)} ${slipCond.op} ${fmt(slipCond.value)}, so slip joints and no flange (DUC-18).`);
    } else {
      const pc = s.pressureClass ?? ctx.library.defaults.pressureClass;
      const t = R.table(DUCT_JOINTS);
      const ci = t.columns.findIndex((c) => c.key === 'pressure_class');
      const row = t.rows.findIndex((r, i) => String(r[ci]).includes(`(${pc})`) && R.rowInRange(DUCT_JOINTS, i, 'longest_side_mm', longest));
      b.use('DUC-17');
      if (row < 0) {
        b.missing.push({ ruleId: 'DUC-17', what: `flange size for a duct with a ${fmt(longest)} longest side, pressure class ${pc} (not in the Duct data table)` });
        b.why.push(`Joints: a ${fmt(longest)} longest side at pressure class ${pc} isn't in the Duct data joints table; no flange allowance added.`);
      } else {
        const flange = R.cell('DUC-17', DUCT_JOINTS, row, 'flange_height_mm');
        const stiffener = R.text(DUCT_JOINTS, row, 'stiffener');
        if (!flange) {
          slip = true;
          b.why.push(`Joints: ${R.text(DUCT_JOINTS, row, 'joint')} (Duct data table), no flange.`);
        } else {
          b.use('DUC-17', flange.source);
          projection = flange.value;
          let line = `Joints: ${R.text(DUCT_JOINTS, row, 'joint')}, flange ${fmt(flange.value)} per side (DUC-17, Duct data table, class ${pc}, longest side ${fmt(longest)})`;
          if (stiffener && !/^none$/i.test(stiffener.trim())) {
            const st = R.param('DUC-17', 'stiffener_max');
            if (st) {
              b.use('DUC-17', st.source);
              projection = Math.max(projection, st.value);
              line += `; stiffener ${stiffener}, allowed up to ${fmt(st.value)} (DUC-17 stiffener_max)`;
            }
          }
          b.why.push(`${line}.`);
        }
      }
    }
  }

  const body = { w: W, d: D };
  const insulated = ins > 0 ? { w: W + twice(ins), d: D + twice(ins) } : undefined;
  const allow = projection ? Math.max(ins, projection + insOverJoint) : ins;
  const outer = { w: W + twice(allow), d: D + twice(allow) };
  b.why.push(`Overall envelope ${fmt(outer.w)} x ${fmt(outer.d)} = duct + 2 x (${fmt(projection)} joints + ${fmt(projection ? insOverJoint : ins)} insulation) (GEN-05).`);
  const facts: ServiceFacts = { service: s, type, classes: classesFor(type, undefined, ctx), insulation: ins, ductW: Math.max(W, D), slipJoint: slip, insulationMethod: method, damper };
  return { serviceId: s.id, form: 'duct', round: shape === 'circular', oval: shape === 'flat-oval', body, insulated, outer, facts, why: b.why, sources: b.sources, ruleIds: [...b.ruleIds], missing: b.missing, errors: b.errors };
}

/** Self-supporting fire-rated board duct (FIR-16): board each side of the airway, then the normal duct clearances. */
function boardDuct(s: Service, type: ServiceType, ctx: EngineContext, b: Builder, W: number, D: number, damper: boolean): Envelope {
  const req = ctx.rules.requirement('FIR-16');
  b.use('FIR-16', ...req.sources.filter((x) => x.kind === 'rule' && x.field === 'recommended'));
  if (req.rec === null || req.needsValue) b.missing.push({ ruleId: 'FIR-16', what: 'fire-rated board thickness' });
  const t = req.rec ?? 0;
  const size = { w: W + twice(t), d: D + twice(t) };
  b.why.push(`Fire-rated board duct: ${fmt(t)} board each side of the ${fmt(W)} x ${fmt(D)} airway (FIR-16${req.prac !== null && req.prac !== t ? `; ${fmt(req.prac)} board for shorter fire ratings` : ''}). No separate insulation or flanges.`);
  b.why.push(`Overall envelope ${fmt(size.w)} x ${fmt(size.d)} (GEN-05).`);
  const facts: ServiceFacts = { service: s, type, classes: classesFor(type, undefined, ctx), insulation: 0, ductW: Math.max(size.w, size.d), slipJoint: true, damper };
  return { serviceId: s.id, form: 'duct', round: false, body: size, outer: size, facts, why: b.why, sources: b.sources, ruleIds: [...b.ruleIds], missing: b.missing, errors: b.errors };
}

function pipeEnvelope(s: Service, type: ServiceType, ctx: EngineContext): Envelope {
  const R = ctx.rules;
  const b = new Builder();
  const material = s.material ?? type.material ?? 'other';
  const joint = s.joint ?? type.joint ?? 'welded';
  let od: number | undefined;
  let steelRow = -1;
  if (material === 'steel' && s.dn !== undefined) steelRow = R.findRow(STEEL_PIPE, 'dn', s.dn);

  if (s.od !== undefined && s.od > 0) {
    od = s.od;
    b.input(s, 'od', od);
    b.why.push(`Pipe OD ${fmt(od)} (entered).`);
  } else if (material === 'steel' && s.dn !== undefined) {
    if (steelRow < 0) b.errors.push(`DN${s.dn} isn't in the Pipe data steel table. Enter the outside diameter.`);
    else {
      const via = R.tableRule(STEEL_PIPE);
      const c = R.cell(via, STEEL_PIPE, steelRow, 'od_mm')!;
      b.use(via, c.source);
      od = c.value;
      b.why.push(`Steel DN${s.dn}: OD ${fmt(od)} (Pipe data table).`);
    }
  } else {
    b.errors.push(material === 'copper' ? 'Enter the copper outside diameter (e.g. 35).' : material === 'steel' ? 'Enter the pipe DN or outside diameter.' : 'Enter the outside diameter: the rulebook has no size table for this material.');
  }
  if (material === 'copper' && od !== undefined && R.findRow(COPPER_OD, 'od_mm', od) < 0) {
    b.why.push(`Note: ${fmt(od)} isn't a copper size in the Pipe data table (BS EN 1057).`);
  }

  const nominal = material === 'copper' ? od : (s.dn ?? od);
  const ins = od === undefined ? 0 : insulationThickness(s, type, ctx, b, od, nominal);

  let jointDia = 0;
  if (od !== undefined && joint === 'flanged') {
    const pn = s.pn ?? ctx.library.defaults.pn;
    const via = R.tableRule(STEEL_PIPE);
    const f = steelRow >= 0 ? R.cell(via, STEEL_PIPE, steelRow, `flange_od_pn${pn}`) : null;
    if (!f) b.errors.push('Flanged joints need a steel DN that is in the Pipe data table.');
    else {
      b.use(via, f.source);
      jointDia = f.value;
      b.why.push(`Flanges: OD ${fmt(f.value)} at PN${pn} (Pipe data table).`);
    }
  }
  if (od !== undefined && joint === 'coupling' && material === 'cast-iron') {
    const req = R.requirement('PIP-14');
    b.use('PIP-14', ...req.sources);
    if (req.rec === null || req.needsValue) {
      b.missing.push({ ruleId: 'PIP-14', what: 'coupling projection of cast iron pipes' });
      b.why.push('Couplings: PIP-14 needs a value, so the envelope uses the pipe OD only.');
    }
    if (req.rec !== null) {
      jointDia = od + twice(req.rec);
      b.why.push(`Couplings: ${fmt(req.rec)} per side (PIP-14).`);
    }
  }

  const d0 = od ?? 0;
  const insulatedDia = ins > 0 ? d0 + twice(ins) : 0;
  const outerDia = Math.max(d0 + twice(ins), jointDia > 0 ? jointDia + twice(ins) : 0);
  if (jointDia > 0 && ins > 0) b.why.push(`At joints the insulation box is ${fmt(jointDia + twice(ins))} (joint ${fmt(jointDia)} + 2 x ${fmt(ins)} insulation).`);
  b.why.push(`Overall envelope ${fmt(outerDia)} dia (GEN-05).`);
  const facts: ServiceFacts = { service: s, type, classes: classesFor(type, material, ctx), insulation: ins, dn: s.dn, od, material, joint };
  return {
    serviceId: s.id,
    form: 'pipe',
    round: true,
    body: { w: d0, d: d0 },
    insulated: insulatedDia ? { w: insulatedDia, d: insulatedDia } : undefined,
    outer: { w: outerDia, d: outerDia },
    facts,
    why: b.why,
    sources: b.sources,
    ruleIds: [...b.ruleIds],
    missing: b.missing,
    errors: b.errors,
  };
}

export function envelopeOf(s: Service, ctx: EngineContext): Envelope {
  const e = envelopeOfService(s, ctx);
  return s.leg ? branchLeg(e, s, ctx) : e;
}

/**
 * A low-level branch leg (D99): in the riser on its floors only, like in-riser
 * equipment, and as wide as its valve and meter set where that is given.
 */
function branchLeg(e: Envelope, s: Service, ctx: EngineContext): Envelope {
  const leg = s.leg!;
  e.facts.atLevel = true;
  if (e.errors.length && !(e.outer.w > 0)) {
    const form = ctx.types.get(s.type)?.form;
    e.errors = [`Enter the branch size of ${leg.of} (its Branches settings: ${form === 'duct' ? 'branch width and height, or diameter' : 'branch DN'}).`];
  }
  const set = leg.setWidth;
  if (set && (leg.valves || leg.meter)) {
    e.why.push(`Valve and meter set ${fmt(set)} across at its widest (entered).`);
    e.sources = [...e.sources, { kind: 'input', serviceId: leg.of, field: 'setWidth', value: set }];
    if (set > e.outer.w) e.outer = { ...e.outer, w: set };
    if (set > e.outer.d) e.outer = { ...e.outer, d: set };
  }
  return e;
}

function envelopeOfService(s: Service, ctx: EngineContext): Envelope {
  const type = ctx.types.get(s.type);
  if (!type) {
    return {
      serviceId: s.id,
      form: 'pipe',
      round: false,
      body: { w: 0, d: 0 },
      outer: { w: 0, d: 0 },
      facts: { service: s, type: { id: s.type, name: s.type, short: s.type, discipline: 'pipework', form: 'pipe', classes: [], insulated: false, colour: '#999999' }, classes: [], insulation: 0 },
      why: [],
      sources: [],
      ruleIds: [],
      missing: [],
      errors: [`Unknown service type '${s.type}'.`],
    };
  }
  switch (type.form) {
    case 'duct':
      return ductEnvelope(s, type, ctx);
    case 'pipe':
      return pipeEnvelope(s, type, ctx);
    case 'vrf':
      return vrfEnvelope(s, type, ctx);
    default:
      return electricalEnvelope(s, type, ctx);
  }
}
