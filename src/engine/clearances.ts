/**
 * Clearance requirements (SPEC 6.2). Every requirement is returned as a clear
 * gap between the two overall envelopes (or envelope and wall), converted from
 * however the rule measures it (insulation face, flange, centreline...), with
 * the conversion written into its text.
 *
 * Between two services the gap needed is the larger of what each needs
 * (decision D10), plus any rule for the pair (Table 25 / Table 26).
 *
 * Ducts, simple mode: DUC-01 to DUC-08 (MoD / BSRIA). Ducts, detailed mode:
 * BS 8313 Annex B (DUC-10 to DUC-16), with the riser front as the access side
 * (decision D18). Pipes: PIP-01 to PIP-07 and PIP-13.
 */
import type { DuctCheckMode } from '../project/schema.ts';
import type { FaceSideOption } from '../rules/schema.ts';
import type { Face, MepOptions, Toward } from './clearances-mep.ts';
import { facesWorkingSpace, mepPairRules, mepSide, OPPOSITE_FACE } from './clearances-mep.ts';
import type { EngineContext } from './context.ts';
import { meets } from './rules-access.ts';
import { half } from './num.ts';
import type { Envelope, Requirement, ValueSource } from './types.ts';

export type { Face, Toward } from './clearances-mep.ts';

/** Annex B choice for one duct: access from the front only, or front plus one side. */
export interface AnnexChoice {
  sides: 'one' | 'both';
  lateral?: 'left' | 'right';
}

export interface ClearanceOptions extends MepOptions {
  ductCheck: DuctCheckMode;
  /** Annex B choice per duct (detailed mode). */
  annex?: Map<string, AnnexChoice>;
}

const T25 = 'screwed_spacing_tn1092_t25';
const T26 = 'grooved_spacing_tn1092_t26';
const GEBERIT = 'press_fit_geberit';

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** Convert a requirement measured from a surface `offset` inside the envelope to a clear gap between envelopes. */
function shift(r: Requirement, offset: number, how: string): Requirement {
  if (!offset) return r;
  const f = (v: number | null) => (v === null ? null : Math.max(0, v - offset));
  return { ...r, rec: f(r.rec), prac: f(r.prac), text: `${r.text} (${how}: less ${fmt(offset)})` };
}

const label = (e: Envelope) => e.serviceId;
const isScrewedBare = (e: Envelope) => e.form === 'pipe' && e.facts.joint === 'screwed' && e.facts.insulation === 0;
const isGrooved = (e: Envelope) => e.form === 'pipe' && e.facts.joint === 'grooved';

// ---------------------------------------------------------------------------
// Ducts
// ---------------------------------------------------------------------------

function insulatedAfter(e: Envelope): boolean {
  return e.facts.insulation > 0 && e.facts.insulationMethod !== 'pre-insulated';
}

/** MoD / BSRIA simple mode: X to walls (DUC-01/03/05/07), S between services (DUC-02/04/06/08), picked by W (D3e). */
function ductSimple(e: Envelope, toward: Toward, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  const toWall = toward.kind !== 'service';
  const ids = insulatedAfter(e) ? (toWall ? ['DUC-01', 'DUC-03'] : ['DUC-02', 'DUC-04']) : toWall ? ['DUC-05', 'DUC-07'] : ['DUC-06', 'DUC-08'];
  const W = e.facts.ductW ?? 0;
  for (const id of ids) {
    if (!R.isActive(id)) continue;
    const c = R.condition(id, /^W$/i);
    if (c && !meets(c, W)) continue;
    const req = R.requirement(id, `${label(e)}: ${R.get(id).rule.rule}`);
    if (c) req.sources = [...req.sources, c.source];
    return [req];
  }
  return [];
}

/** Annex B rule for a face of a given length (D3a: duct + insulation on that face; exactly 500 is "up to 500"). */
function annexRule(e: Envelope, faceLength: number, ctx: EngineContext): { id: string; sources: ValueSource[] } | null {
  const R = ctx.rules;
  if (e.facts.slipJoint) return R.isActive('DUC-13') ? { id: 'DUC-13', sources: [] } : null;
  const ids = insulatedAfter(e) ? ['DUC-14', 'DUC-15', 'DUC-16'] : ['DUC-10', 'DUC-11', 'DUC-12'];
  for (const id of ids) {
    if (!R.isActive(id)) continue;
    const max = R.param(id, 'max_size');
    const over = R.param(id, 'over_size');
    if (max && faceLength > max.value) continue;
    if (over && faceLength <= over.value) continue;
    return { id, sources: [max?.source, over?.source].filter((x) => x !== undefined) };
  }
  return null;
}

function annexOptions(id: string, ctx: EngineContext): FaceSideOption[] {
  const p = ctx.rules.get(id).rule.recommended.parsed;
  return p.kind === 'face-side' ? p.options : [];
}

/** Value of a face gap, resolving X from DUC-14 (D3b: DUC-15 uses DUC-14's X). */
function faceValue(o: FaceSideOption, e: Envelope, ctx: EngineContext): { value: number | null; sources: ValueSource[]; text: string } {
  if (typeof o.face === 'number') return { value: o.face, sources: [], text: fmt(o.face) };
  const key = e.facts.insulationMethod === 'after-unclad' ? 'X_unclad' : 'X_clad';
  const x = ctx.rules.param('DUC-14', key);
  return x ? { value: x.value, sources: [x.source], text: `X = ${fmt(x.value)} (DUC-14 ${key})` } : { value: null, sources: [], text: 'X (needs a value)' };
}

function faceLength(e: Envelope, face: Face): number {
  const s = e.insulated ?? e.body;
  return face === 'back' || face === 'front' ? s.w : s.d;
}

/** Choices to try for a duct in Annex B mode (from the front face's rule). */
export function annexChoices(e: Envelope, ctx: EngineContext): AnnexChoice[] {
  const r = annexRule(e, faceLength(e, 'front'), ctx);
  if (!r) return [{ sides: 'one' }];
  const kinds = new Set(annexOptions(r.id, ctx).map((o) => o.sides));
  const out: AnnexChoice[] = [];
  if (kinds.has('one')) out.push({ sides: 'one' });
  if (kinds.has('both')) out.push({ sides: 'both', lateral: 'left' }, { sides: 'both', lateral: 'right' });
  return out.length ? out : [{ sides: 'one' }];
}

function ductAnnex(e: Envelope, face: Face, toward: Toward, choice: AnnexChoice, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  // The front is the access side (D18): towards the door (or a walkway) nothing more is needed.
  if (face === 'front' && toward.kind === 'door') return [];
  const access = face === 'front' || (choice.sides === 'both' && face === choice.lateral);
  const rule = annexRule(e, faceLength(e, access ? 'front' : face), ctx);
  if (!rule) return [];
  const opts = annexOptions(rule.id, ctx);
  const opt = opts.find((o) => o.sides === choice.sides) ?? opts[0];
  if (!opt) return [];
  const src: ValueSource[] = [...rule.sources];
  let value: number | null;
  let what: string;
  if (access) {
    value = opt.side;
    src.push({ kind: 'rule', ruleId: rule.id, field: 'recommended', value: opt.side });
    what = `clear access width ${fmt(opt.side)} on the ${face === 'front' ? 'front (access side)' : `${face} (second access side)`}`;
  } else {
    const fv = faceValue(opt, e, ctx);
    value = fv.value;
    src.push(...fv.sources);
    if (typeof opt.face === 'number') src.push({ kind: 'rule', ruleId: rule.id, field: 'recommended', value: opt.face });
    what = `face gap ${fv.text} at the ${face} face`;
  }
  return [R.custom(rule.id, value, value, src, `${label(e)}: BS 8313 Annex B ${rule.id}, ${what} (${choice.sides === 'one' ? 'access from the front' : `access from the front and the ${choice.lateral}`})`)];
}

// ---------------------------------------------------------------------------
// Pipes
// ---------------------------------------------------------------------------

function pipeSide(e: Envelope, toward: Toward, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  const f = e.facts;
  const out: Requirement[] = [];
  const toWall = toward.kind !== 'service';
  const other = toward.kind === 'service' ? toward.other : undefined;
  const outerR = half(e.outer.w);
  const odR = half(f.od ?? 0);
  const insulated = f.insulation > 0;
  const name = label(e);

  if (insulated && e.insulated) {
    const id = toWall ? 'PIP-02' : 'PIP-01';
    if (R.isActive(id)) out.push(shift(R.requirement(id, `${name}: ${R.get(id).rule.rule}`), half(e.outer.w - e.insulated.w), 'measured from the insulation face, inside the joint boxes'));
  }

  switch (f.joint) {
    case 'flanged': {
      const id = insulated ? 'PIP-05' : 'PIP-04';
      if (R.isActive(id)) out.push(R.requirement(id, `${name}: ${R.get(id).rule.rule}`));
      break;
    }
    case 'screwed': {
      if (insulated || !R.isActive('PIP-03')) break;
      if (other && isScrewedBare(other)) break; // pair rule (Table 25) covers it
      const prac = R.requirement('PIP-03');
      const row = f.dn === undefined ? -1 : R.findRow(T25, 'pipe_dn', f.dn);
      const a = row >= 0 ? R.cell('PIP-03', T25, row, 'wall_to_cl') : null;
      const rec = a ? Math.max(0, a.value - outerR) : null;
      const text = a
        ? `${name}: Table 25 wall to centreline ${fmt(a.value)} for DN${f.dn}${toWall ? '' : ' (also used towards a service that isn’t a screwed pipe)'}, less ${fmt(outerR)} to the pipe surface; practical ${fmt(prac.prac ?? 0)} clear (PIP-03)`
        : `${name}: PIP-03 Table 25 has no wall distance for ${f.dn === undefined ? 'a pipe without a DN' : `DN${f.dn}`}`;
      const r = R.custom('PIP-03', rec, prac.prac, [...(a ? [a.source] : []), ...prac.sources], text);
      if (!a) r.needsValue = true;
      out.push(r);
      break;
    }
    case 'grooved': {
      if (!R.isActive('PIP-06')) break;
      const coupling = outerR - odR;
      if (toWall) {
        const row = f.dn === undefined ? -1 : R.findRow(T26, 'pipe_b', f.dn);
        const c = row >= 0 ? R.cell('PIP-06', T26, row, 'c_wall_to_cl') : null;
        if (c) {
          const v = Math.max(0, c.value - outerR);
          out.push(R.custom('PIP-06', v, v, [c.source], `${name}: Table 26 column C wall to centreline ${fmt(c.value)} for DN${f.dn}, less ${fmt(outerR)} to the envelope`));
        } else {
          const r = R.custom('PIP-06', null, null, [], `${name}: Table 26 has no wall distance for ${f.dn === undefined ? 'a pipe without a DN' : `DN${f.dn}`}`);
          r.needsValue = true;
          out.push(r);
        }
        const thr = R.param('PIP-06', 'size_threshold');
        const small = R.param('PIP-06', 'wall_gap_small');
        const large = R.param('PIP-06', 'wall_gap_large');
        if (thr && small && large && f.dn !== undefined) {
          const g = f.dn <= thr.value ? small : large;
          const v = Math.max(0, g.value - coupling);
          out.push(R.custom('PIP-06', v, v, [thr.source, g.source], `${name}: coupling to wall ${fmt(g.value)} (PIP-06, DN${f.dn} ${f.dn <= thr.value ? 'up to' : 'over'} ${fmt(thr.value)}; D3d/D19)${coupling ? `, less ${fmt(coupling)} insulation` : ''}`));
        }
      } else {
        const j = R.param('PIP-06', 'joint_to_next_pipe');
        if (j) {
          const v = Math.max(0, j.value - coupling);
          out.push(R.custom('PIP-06', v, v, [j.source], `${name}: joint to next pipe ${fmt(j.value)} (PIP-06)${coupling ? `, less ${fmt(coupling)} insulation` : ''}`));
        }
      }
      break;
    }
    case 'press-fit': {
      if (!R.isActive('PIP-07') || f.od === undefined) break;
      const row = R.findRowAtLeast(GEBERIT, 'od_mm', f.od);
      if (row < 0) {
        const r = R.custom('PIP-07', null, null, [], `${name}: the Geberit press-fit table stops below ${fmt(f.od)} OD`);
        r.needsValue = true;
        out.push(r);
        break;
      }
      const key = R.cell('PIP-07', GEBERIT, row, 'od_mm')!;
      const g = R.cell('PIP-07', GEBERIT, row, toWall ? 'wall_gap_a' : 'adjacent_gap_b');
      if (g) {
        const ins = outerR - odR;
        const v = Math.max(0, g.value - ins);
        const rowNote = key.value === f.od ? '' : ` (${fmt(f.od)} OD between table sizes: ${fmt(key.value)} row used, D20)`;
        out.push(R.custom('PIP-07', v, v, [key.source, g.source], `${name}: press tool ${toWall ? 'gap to wall a' : 'gap to adjacent pipe b'} ${fmt(g.value)}${rowNote} (PIP-07, Geberit table)${ins ? `, less ${fmt(ins)} insulation` : ''}`));
      }
      break;
    }
    default: {
      if (insulated || !R.isActive('PIP-13')) break;
      out.push(R.requirement('PIP-13', `${name}: ${R.get('PIP-13').rule.rule}`));
    }
  }
  return out;
}

/** Rules that apply to a pair as a pair: Table 25 (both screwed, uninsulated) and Table 26 (both grooved). */
function pairRules(a: Envelope, b: Envelope, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  const out: Requirement[] = [];
  const radii = half(a.outer.w) + half(b.outer.w);
  if (isScrewedBare(a) && isScrewedBare(b) && R.isActive('PIP-03')) {
    const prac = R.requirement('PIP-03');
    const big = Math.max(a.facts.dn ?? Infinity, b.facts.dn ?? Infinity);
    const small = Math.min(a.facts.dn ?? Infinity, b.facts.dn ?? Infinity);
    const row = Number.isFinite(big) ? R.findRow(T25, 'pipe_dn', big) : -1;
    const c = row >= 0 ? R.cell('PIP-03', T25, row, `to_dn${small}`) : null;
    const rec = c ? Math.max(0, c.value - radii) : null;
    const r = R.custom(
      'PIP-03',
      rec,
      prac.prac,
      [...(c ? [c.source] : []), ...prac.sources],
      c
        ? `${label(a)} / ${label(b)}: Table 25 centreline ${fmt(c.value)} (DN${big} to DN${small}), less ${fmt(radii)} of pipe; practical ${fmt(prac.prac ?? 0)} clear (PIP-03)`
        : `${label(a)} / ${label(b)}: Table 25 has no spacing for this pair of sizes`,
    );
    if (!c) r.needsValue = true;
    out.push(r);
  }
  if (isGrooved(a) && isGrooved(b) && R.isActive('PIP-06') && a.facts.dn !== undefined && b.facts.dn !== undefined) {
    const read = (pipeA: number, pipeB: number) => {
      const row = R.findRow(T26, 'pipe_b', pipeB);
      return row >= 0 ? R.cell('PIP-06', T26, row, `a_dn${pipeA}`) : null;
    };
    const cells = [read(a.facts.dn, b.facts.dn), read(b.facts.dn, a.facts.dn)].filter((x) => x !== null);
    if (cells.length) {
      const s = Math.max(...cells.map((c) => c.value));
      const v = Math.max(0, s - radii);
      out.push(R.custom('PIP-06', v, v, cells.map((c) => c.source), `${label(a)} / ${label(b)}: Table 26 spacing ${fmt(s)} (DN${a.facts.dn} and DN${b.facts.dn}, staggered joints), less ${fmt(radii)} to the envelopes`));
    } else {
      const r = R.custom('PIP-06', null, null, [], `${label(a)} / ${label(b)}: Table 26 has no spacing for DN${a.facts.dn} and DN${b.facts.dn}`);
      r.needsValue = true;
      out.push(r);
    }
  }
  return out;
}

/**
 * Valve sets at a pipe's branches (D82): the branch valves need tool access
 * (GEN-01) beside the pipe, so the side gaps grow to it. A branch without
 * valves leaves at high level and takes no extra plan space.
 */
function branchValveSide(e: Envelope, face: Face, ctx: EngineContext): Requirement[] {
  const R = ctx.rules;
  const s = e.facts.service;
  const b = s.branches;
  // Teed off low (D99), the set is on the branch leg beside the main, not on the main.
  const onMain = !!b && (b.valves || b.meter) && b.route !== 'low' && (b.at ?? 'none') !== 'none' && !(b.at === 'listed' && !b.levels?.length);
  const onLeg = !!s.leg && (s.leg.valves || s.leg.meter);
  if (!onMain && !onLeg) return [];
  if ((face !== 'left' && face !== 'right') || !R.isActive('GEN-01')) return [];
  return [R.requirement('GEN-01', `${label(e)}: tool access at the ${onLeg ? 'valve and meter set on the branch leg' : 'branch valve set'} (GEN-01)`)];
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

function sideRequirements(e: Envelope, face: Face, toward: Toward, ctx: EngineContext, opts: ClearanceOptions): Requirement[] {
  if (e.errors.length && !e.outer.w) return [];
  const extra = mepSide(e, face, toward, ctx, opts);
  if (e.form === 'duct') {
    if (opts.ductCheck === 'annex-b') return [...ductAnnex(e, face, toward, opts.annex?.get(e.serviceId) ?? { sides: 'one' }, ctx), ...extra];
    return [...ductSimple(e, toward, ctx), ...extra];
  }
  if (e.form === 'pipe') return [...pipeSide(e, toward, ctx), ...branchValveSide(e, face, ctx), ...extra];
  return extra;
}

/** What one service needs on one face, towards a wall, the door line or another service (whose face looking back is `otherFace`). */
export function ownRequirements(e: Envelope, face: Face, toward: Envelope | 'wall' | 'door', ctx: EngineContext, opts: ClearanceOptions, otherFace: Face = OPPOSITE_FACE[face]): Requirement[] {
  return sideRequirements(e, face, toward === 'wall' || toward === 'door' ? { kind: toward } : { kind: 'service', other: toward, face: otherFace }, ctx, opts);
}

/**
 * Gap needed between a service's own face and the side of the riser it looks
 * at. Its front looks across the riser (the door line for a back-wall service,
 * the far side for a side-wall one) and is treated like the door line (D11);
 * every other face looks at a wall.
 */
export function wallRequirements(e: Envelope, face: Face, ctx: EngineContext, opts: ClearanceOptions): Requirement[] {
  return sideRequirements(e, face, face === 'front' ? { kind: 'door' } : { kind: 'wall' }, ctx, opts);
}

/**
 * Gap needed between two services. `faceA` is A's own face that looks at B,
 * `faceB` B's own face that looks at A (default: the opposite face, as in one
 * row). The larger of what each needs (D10), plus pair rules. Two fronts
 * facing each other share the working space between them (decision D58).
 */
export function pairRequirements(a: Envelope, faceA: Face, b: Envelope, ctx: EngineContext, opts: ClearanceOptions, faceB: Face = OPPOSITE_FACE[faceA]): Requirement[] {
  return [
    ...sideRequirements(a, faceA, { kind: 'service', other: b, face: faceB }, ctx, opts),
    ...sideRequirements(b, faceB, { kind: 'service', other: a, face: faceA }, ctx, opts),
    ...pairRules(a, b, ctx),
    ...mepPairRules(a, faceA, b, ctx, opts, faceB),
  ];
}

export { facesWorkingSpace };

/** The largest gap the requirements ask for (recommended or practical), ignoring values still needed. */
export function neededGap(reqs: Requirement[], level: 'rec' | 'prac'): number {
  let g = 0;
  for (const r of reqs) {
    const v = level === 'rec' ? (r.rec ?? r.prac) : r.fixed ? (r.rec ?? r.prac) : (r.prac ?? r.rec);
    if (v !== null && v > g) g = v;
  }
  return g;
}
