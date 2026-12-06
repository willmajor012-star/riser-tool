/**
 * Clearances for electrical, containment and refrigerant services, the walk-in
 * working space, fire dampers and floor penetration seals (SPEC 6.2, 6.5, 6.6).
 * Like clearances.ts, every requirement is returned as a clear gap between
 * overall envelopes, converted from however the rule measures it.
 *
 * Electrical: ELE-01 (separation from other services), ELE-03 (trunking lid),
 * ELE-04 (tray stand-off), ELE-05 / ELE-06 (gangways at boards, walk-in),
 * ELE-11 (busbar back gap and tap-off zone), ELE-13 (data next to power).
 * Refrigerant: REF-12 (from electrical), REF-14 (comms from power), and the
 * insulated pipe rules PIP-01 / PIP-02 for the pipes at the tray edges.
 * Walk-in: ACC-01, ACC-02, ACC-05 in front of the services.
 * Fire: FIR-03 to FIR-05 at dampers; FIR-08 to FIR-11 at floor seals when the
 * riser is fire-stopped at every floor.
 */
import type { SealMode } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import { fmt } from './envelope-base.ts';
import { half } from './num.ts';
import type { Envelope, Requirement, Size, ValueSource } from './types.ts';
import { ELECTRICAL_FORMS } from './types.ts';

export type Face = 'back' | 'front' | 'left' | 'right';
/** What a face looks at. For a service, `face` is the other service's own face looking back (default: the opposite face). */
export type Toward = { kind: 'wall' } | { kind: 'door' } | { kind: 'service'; other: Envelope; face?: Face };

/** A front face looking at the door line, an empty side of the riser, or another front across the riser: the working space. */
export const facesWorkingSpace = (face: Face, toward: Toward) => face === 'front' && (toward.kind === 'door' || (toward.kind === 'service' && toward.face === 'front'));

export const OPPOSITE_FACE: Record<Face, Face> = { left: 'right', right: 'left', back: 'front', front: 'back' };

export interface MepOptions {
  walkIn?: boolean;
  fireStopped?: boolean;
  seals?: SealMode;
}

export const TRAY_STANDOFF = 'tray_standoff_tn1092_t39';

export const isElectrical = (e: Envelope) => ELECTRICAL_FORMS.includes(e.form);
const has = (e: Envelope, c: string) => e.facts.classes.includes(c);

/** Offset from the overall envelope back to an inner outline, on the axis a face looks along. */
function offset(e: Envelope, inner: Size, face: Face): number {
  return face === 'left' || face === 'right' ? half(e.outer.w - inner.w) : half(e.outer.d - inner.d);
}

function shifted(r: Requirement, by: number, how: string): Requirement {
  if (!by) return r;
  const f = (v: number | null) => (v === null ? null : Math.max(0, v - by));
  return { ...r, rec: f(r.rec), prac: f(r.prac), text: `${r.text} (${how}: less ${fmt(by)})` };
}

function plus(r: Requirement, by: number, how: string, src: ValueSource[]): Requirement {
  if (!by) return r;
  const f = (v: number | null) => (v === null ? null : v + by);
  return { ...r, rec: f(r.rec), prac: f(r.prac), sources: [...r.sources, ...src], text: `${r.text} + ${fmt(by)} ${how}` };
}

/** Rule value for a fixed-size requirement from a parameter (rec = prac = the parameter). */
function fromParam(ctx: EngineContext, id: string, key: string, text: string): Requirement | null {
  const p = ctx.rules.param(id, key);
  return p ? ctx.rules.custom(id, p.value, p.value, [p.source], text) : null;
}

/** ELE-04: tray stand-off from the wall, by tray width (Electrical data, Table 39). */
function trayStandoff(e: Envelope, ctx: EngineContext): Requirement {
  const R = ctx.rules;
  const w = e.outer.w;
  const row = R.findRowAtLeast(TRAY_STANDOFF, 'bracket_length_a', w);
  const a = row >= 0 ? R.cell('ELE-04', TRAY_STANDOFF, row, 'bracket_length_a') : null;
  const c = row >= 0 ? R.cell('ELE-04', TRAY_STANDOFF, row, 'standoff_c') : null;
  if (!a || !c) {
    const r = R.custom('ELE-04', null, null, [], `${e.serviceId}: tray stand-off for a ${fmt(w)} tray (wider than the Electrical data bracket table)`);
    r.needsValue = true;
    return r;
  }
  return R.custom('ELE-04', c.value, c.value, [a.source, c.source], `${e.serviceId}: tray stand-off ${fmt(c.value)} from the wall for a ${fmt(w)} tray (bracket ${fmt(a.value)}, Electrical data) (ELE-04)`);
}

/** Zone the service needs in front of it for its own sake (busbar tap-offs, trunking lids). */
function frontZone(e: Envelope, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  if (e.form === 'busbar' && R.isActive('ELE-11')) {
    const r = fromParam(ctx, 'ELE-11', 'tap_off_zone', `${e.serviceId}: tap-off zone in front of the busbar (ELE-11)`);
    return r ? [r] : [];
  }
  if (e.form === 'trunking' && R.isActive('ELE-03')) return [R.requirement('ELE-03', `${e.serviceId}: access on the lid side of the trunking (ELE-03)`)];
  return [];
}

function electricalSide(e: Envelope, face: Face, toward: Toward, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  const out: Requirement[] = [];
  if (toward.kind === 'wall' && face === 'back') {
    if ((e.form === 'tray' || e.form === 'ladder') && R.isActive('ELE-04')) out.push(trayStandoff(e, ctx));
    if (e.form === 'busbar' && R.isActive('ELE-11')) {
      const edge = e.facts.mounting === 'edgewise' ? fromParam(ctx, 'ELE-11', 'edgewise_gap', `${e.serviceId}: gap behind an edgewise busbar (ELE-11)`) : null;
      out.push(edge ?? R.requirement('ELE-11', `${e.serviceId}: gap from the back of the busbar to the wall (ELE-11; 0 only where the busbar has no fire barriers)`));
    }
  }
  if (face === 'front' && toward.kind !== 'wall') out.push(...frontZone(e, ctx));
  if (toward.kind === 'service' && !isElectrical(toward.other) && R.isActive('ELE-01')) {
    out.push(R.requirement('ELE-01', `${e.serviceId}: cables and containment kept apart from ${toward.other.serviceId} (ELE-01)`));
  }
  return out;
}

function vrfSide(e: Envelope, face: Face, toward: Toward, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  const out: Requirement[] = [];
  const edge = e.facts.vrf?.edge ?? 0;
  const lateral = face === 'left' || face === 'right';
  if (toward.kind === 'wall' && face === 'back') {
    if (R.isActive('ELE-04')) out.push(trayStandoff(e, ctx));
    return out;
  }
  if (toward.kind === 'service' && isElectrical(toward.other)) {
    if (R.isActive('REF-12')) out.push(R.requirement('REF-12', `${e.serviceId}: refrigerant kept apart from ${toward.other.serviceId} (REF-12)`));
    return out;
  }
  const id = toward.kind === 'service' ? 'PIP-01' : 'PIP-02';
  if (R.isActive(id) && e.facts.insulation > 0) {
    const r = R.requirement(id, `${e.serviceId}: ${R.get(id).rule.rule}`);
    out.push(lateral ? shifted(r, edge, 'the outer pipe sits inside the tray edge margin') : r);
  }
  return out;
}

/**
 * In-riser equipment (D76), e.g. a branch valve and meter set: spanner room at
 * the valves and fittings on each side (GEN-01). Its back is fixed to the wall
 * or a frame; the front is the working space.
 */
function equipmentSide(e: Envelope, face: Face, toward: Toward, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  if ((face === 'left' || face === 'right') && R.isActive('GEN-01')) return [R.requirement('GEN-01', `${e.serviceId}: tool access at the valves and fittings (GEN-01)`)];
  return [];
}

/** Walk-in riser: what the door line (the far side of the working space) needs in front of a service. */
function walkInFront(e: Envelope, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  const out: Requirement[] = [];
  const name = e.serviceId;
  if (R.isActive('ACC-02')) out.push(R.requirement('ACC-02', `${name}: walk-in passageway (ACC-02)`));
  if (R.isActive('ACC-05')) out.push(R.requirement('ACC-05', `${name}: kneeling zone for low-level work (ACC-05)`));
  if (R.isActive('ACC-01')) {
    const p = R.get('ACC-01').rule.recommended.parsed;
    const d = p.kind === 'size' ? (p.dims.find((x) => /^D$/i.test(x.label ?? '')) ?? p.dims[1]) : undefined;
    if (d?.value !== undefined && d.value !== null) out.push(R.custom('ACC-01', d.value, d.value, [{ kind: 'rule', ruleId: 'ACC-01', field: 'recommended', value: d.value }], `${name}: clear working space ${R.get('ACC-01').rule.recommended.text} in front of the services (ACC-01)`));
  }
  const gangway = e.form === 'panel' || e.form === 'busbar';
  if (gangway && R.isActive('ELE-05')) out.push(R.requirement('ELE-05', `${name}: gangway in front of ${e.form === 'panel' ? 'the board' : 'the tap-off units'} (ELE-05)`));
  if (e.form === 'panel' && R.isActive('ELE-06')) {
    const base = R.requirement('ELE-06');
    const leaf = e.facts.doorLeaf ?? e.outer.w;
    if (base.rec !== null) out.push(R.custom('ELE-06', leaf + base.rec, leaf + base.rec, [...base.sources, { kind: 'input', serviceId: name, field: e.facts.service.doorWidth ? 'doorWidth' : 'width', value: leaf }], `${name}: ${fmt(leaf)} door open at 90 degrees + ${fmt(base.rec)} passing width (ELE-06)`));
  }
  if (e.form !== 'busbar') return out;
  // Busbar: the walkway starts at the front of the tap-off zone (ELE-11 note).
  const tap = R.isActive('ELE-11') ? R.param('ELE-11', 'tap_off_zone') : null;
  return tap ? out.map((r) => plus(r, tap.value, 'tap-off zone (ELE-11)', [tap.source])) : out;
}

/**
 * Requirements for the Phase 3 forms, plus (for every form) the walk-in door
 * line and fire dampers at walls. For ducts and pipes only those extras:
 * clearances.ts adds their own rules.
 */
export function mepSide(e: Envelope, face: Face, toward: Toward, ctx: EngineContext, opts: MepOptions): Requirement[] {
  const extra: Requirement[] = [];
  if (opts.walkIn && facesWorkingSpace(face, toward)) extra.push(...walkInFront(e, ctx));
  // Dampers keep FIR-04 from the walls; in a fire-stopped riser every service keeps the seal edge distance
  // (FIR-08) from the walls too, because the floor opening can't extend under them (decision D44).
  if (toward.kind !== 'service') {
    const R = ctx.rules;
    if (isDamper(e) && (toward.kind === 'wall' || opts.fireStopped) && R.isActive('FIR-04')) {
      extra.push(shifted(R.requirement('FIR-04', `${e.serviceId}: fire damper to the riser wall${opts.fireStopped ? ' and slab edge' : ''} (FIR-04)`), offset(e, e.body, face), 'measured from the damper (duct body)'));
    } else if (opts.fireStopped && !e.facts.atLevel && R.isActive('FIR-08')) {
      extra.push(shifted(R.requirement('FIR-08', `${e.serviceId}: service to the edge of the floor seal, inside the riser walls (FIR-08)`), offset(e, sealOutline(e), face), 'measured from the service where it passes the seal'));
    }
  }
  if (e.form === 'duct' || e.form === 'pipe') return extra;
  const own = e.form === 'vrf' ? vrfSide(e, face, toward, ctx) : e.form === 'equipment' ? equipmentSide(e, face, toward, ctx) : electricalSide(e, face, toward, ctx);
  return [...own, ...extra];
}

/** Outline that passes through a floor seal: duct body, pipe insulation (or pipe), tray zone or cable zone. */
export function sealOutline(e: Envelope): Size {
  if (e.form === 'duct') return e.body;
  if (e.form === 'pipe') return e.insulated ?? e.body;
  return e.outer;
}

const isDamper = (e: Envelope) => e.form === 'duct' && !!e.facts.damper;

/** Rules that apply to the pair as a pair (on top of what each needs on its own). */
export function mepPairRules(a: Envelope, faceA: Face, b: Envelope, ctx: EngineContext, opts: MepOptions, faceB: Face = OPPOSITE_FACE[faceA]): Requirement[] {
  const R = ctx.rules;
  const out: Requirement[] = [];
  const names = `${a.serviceId} / ${b.serviceId}`;

  // Data next to power (ELE-13): the divider is on the data containment.
  const data = has(a, 'data-cable') && has(b, 'power-cable') ? a : has(b, 'data-cable') && has(a, 'power-cable') ? b : null;
  if (data && R.isActive('ELE-13')) {
    const divider = data.facts.service.divider ?? 'none';
    const base = R.requirement('ELE-13');
    if (divider === 'steel') {
      const src = base.sources.filter((s) => s.kind === 'rule' && s.field === 'practical');
      out.push(R.custom('ELE-13', base.prac, base.prac, src, `${names}: data next to power with a steel divider (ELE-13)`));
    } else if (divider === 'aluminium') {
      const p = R.param('ELE-13', 'aluminium_divider');
      out.push(p ? R.custom('ELE-13', p.value, p.value, [p.source], `${names}: data next to power with an aluminium divider (ELE-13)`) : { ...R.custom('ELE-13', null, null, [], `${names}: data next to power with an aluminium divider (ELE-13)`), needsValue: true });
    } else {
      const src = base.sources.filter((s) => s.kind === 'rule' && s.field === 'recommended');
      out.push(R.custom('ELE-13', base.rec, base.rec, src, `${names}: data next to power, no divider (ELE-13; 50 with a steel divider)`));
    }
  }
  // VRF transmission (comms) cable runs with the pipes (decision D43).
  const vrfPower = (a.form === 'vrf' && has(b, 'power-cable')) || (b.form === 'vrf' && has(a, 'power-cable'));
  if (vrfPower && R.isActive('REF-14')) out.push(R.requirement('REF-14', `${names}: VRF transmission cable on the tray kept from power cables (REF-14)`));

  // Fire dampers (FIR-03, FIR-05): measured from the damper (duct body) to the other damper or penetration.
  const da = isDamper(a);
  const db = isDamper(b);
  if ((da || db) && !a.facts.atLevel && !b.facts.atLevel) {
    const offA = offset(a, da ? a.body : sealOutline(a), faceA);
    const offB = offset(b, db ? b.body : sealOutline(b), faceB);
    const id = da && db ? 'FIR-03' : 'FIR-05';
    if (R.isActive(id)) out.push(shifted(R.requirement(id, `${names}: ${da && db ? 'between fire dampers' : 'fire damper to the next penetration'} (${id})`), offA + offB, 'measured from the damper and the penetration'));
  }

  // Floor seals in a fire-stopped riser (FIR-08 to FIR-11).
  // Items on the floor (D76) don't pass through the seal.
  if (opts.fireStopped && !(da && db) && !a.facts.atLevel && !b.facts.atLevel) {
    const offA = offset(a, sealOutline(a), faceA);
    const offB = offset(b, sealOutline(b), faceB);
    const how = 'measured between the services where they pass through the seal';
    if ((opts.seals ?? 'multi') === 'separate') {
      const edge = (e: Envelope) => (isDamper(e) ? 'FIR-04' : 'FIR-08');
      const ea = R.requirement(edge(a));
      const eb = R.requirement(edge(b));
      const gap = R.requirement('FIR-11');
      if (R.isActive('FIR-11') && gap.rec !== null && ea.rec !== null && eb.rec !== null) {
        const v = ea.rec + gap.rec + eb.rec;
        out.push(shifted(R.custom('FIR-11', v, v, [...ea.sources, ...gap.sources, ...eb.sources], `${names}: separate apertures ${fmt(gap.rec)} apart (FIR-11), each ${fmt(ea.rec)} / ${fmt(eb.rec)} beyond its service (${edge(a)}, ${edge(b)})`), offA + offB, how));
      }
    } else if (!(da || db)) {
      const collar = a.facts.material === 'plastic' || b.facts.material === 'plastic';
      const id = collar ? 'FIR-10' : 'FIR-09';
      if (R.isActive(id)) out.push(shifted(R.requirement(id, `${names}: ${collar ? 'separate seal (collar on the plastic pipe) to the next seal' : 'service to service in the multi-service seal'} (${id})`), offA + offB, how));
    }
  }
  return out;
}
