/**
 * Arrangement (SPEC 6.3). Auto-layout: a single row against the back wall
 * (GEN-04), in the order the services are listed (or grouped by discipline,
 * decision D59), moved only as far as needed to keep "not adjacent" pairs
 * apart (decision D21). A walk-in riser can instead have a row on each side
 * wall facing a central walkway (decision D60). Gaps come from the clearance
 * rules at recommended values, or at practical values for the "squeezed" size.
 *
 * Locked services (a check-mode position, or one dragged in the sandbox) stay
 * where they are; the rest go in the first place along the walls where they
 * fit at recommended gaps, else at practical gaps, keeping "not adjacent"
 * pairs apart where possible (fitLayout).
 */
import type { ServiceWall } from '../project/schema.ts';
import type { AnnexChoice, ClearanceOptions } from './clearances.ts';
import { annexChoices, neededGap, pairRequirements, wallRequirements } from './clearances.ts';
import { mustNotTouch } from './combinations.ts';
import type { EngineContext } from './context.ts';
import { acrossWalkway, facingPairs, localFace, overlapX, overlapY, place, wallFacings } from './geometry.ts';
import { EXHAUSTIVE_ORDER_LIMIT, half, mm } from './num.ts';
import type { Envelope, PlacedService, ServiceType } from './types.ts';

export type Level = 'rec' | 'prac';

/** Gaps are compared in whole millimetres, as the checks report them. */
const atLeast = (gap: number, need: number) => mm(gap) >= mm(need);

/** Grouped order (D59): wet pipework, then ductwork, refrigerant, electrical, data - so electrical is kept away from wet services. */
const GROUPS: ServiceType['discipline'][] = ['pipework', 'ductwork', 'refrigerant', 'electrical', 'containment'];

/** Services in list order, or grouped by discipline (stable within a group). */
export function baseOrder(envs: Envelope[], order: 'listed' | 'grouped' | undefined): Envelope[] {
  if (order !== 'grouped') return envs;
  const rank = (e: Envelope) => GROUPS.indexOf(e.facts.type.discipline);
  return envs.map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map((x) => x.e);
}

/**
 * In-riser equipment that branches off a service (D76) takes that service's
 * segregation classes too (a valve set on an LTHW main is a hot pipe), so the
 * Combinations tab applies to it.
 */
export function linkParents(envs: Envelope[]): void {
  for (const e of envs) {
    const id = e.facts.service.parent;
    const p = id && id !== e.serviceId ? envs.find((x) => x.serviceId === id) : undefined;
    if (!e.facts.atLevel || !p) continue;
    e.facts.parent = p.serviceId;
    e.facts.classes = [...new Set([...e.facts.classes, ...p.facts.classes.filter((c) => c !== 'insulated')])];
  }
}

/**
 * In-riser equipment goes at the end of the row (D78), after the services that
 * run up through the slab, in the order of the mains it serves. Placed between
 * the mains it would push them apart on every floor and widen the slab opening.
 */
export function equipmentLast(envs: Envelope[], through?: string[]): Envelope[] {
  const main = envs.filter((e) => !e.facts.atLevel);
  const order = through ?? main.map((e) => e.serviceId);
  const rank = (e: Envelope) => {
    const i = e.facts.parent ? order.indexOf(e.facts.parent) : -1;
    return i < 0 ? order.length : i;
  };
  const kit = envs.map((e, i) => ({ e, i })).filter((x) => x.e.facts.atLevel && !x.e.facts.service.leg).sort((x, y) => rank(x.e) - rank(y.e) || x.i - y.i).map((x) => x.e);
  const byId = new Map(envs.map((e) => [e.serviceId, e]));
  return [...withLegs(main.map((e) => e.serviceId), envs).map((id) => byId.get(id)!), ...kit];
}

/**
 * Low-level branch legs (D99) stand beside their mains: after the main, or
 * after a run of mains of the same discipline that each have one (flow and
 * return, then their two legs), so a pair of mains isn't split.
 */
function withLegs(through: string[], envs: Envelope[]): string[] {
  const legOf = new Map<string, string>();
  for (const e of envs) if (e.facts.service.leg) legOf.set(e.facts.service.leg.of, e.serviceId);
  if (!legOf.size) return through;
  const disc = new Map(envs.map((e) => [e.serviceId, e.facts.type.discipline]));
  const out: string[] = [];
  let pending: string[] = [];
  through.forEach((id, i) => {
    out.push(id);
    const leg = legOf.get(id);
    if (leg) pending.push(leg);
    const next = through[i + 1];
    if (!(next && legOf.has(next) && disc.get(next) === disc.get(id))) {
      out.push(...pending);
      pending = [];
    }
  });
  return [...out, ...[...legOf.values()].filter((id) => !out.includes(id) && disc.has(id))];
}

/**
 * Order for the row: list order, changed as little as possible so "not
 * adjacent" pairs aren't next to each other on any level (a service that stops
 * part way up no longer separates the two above it).
 */
export function orderRow(envs: Envelope[], ctx: EngineContext, levelsOf?: Map<string, string[]>): string[] {
  const through = orderThrough(envs.filter((e) => !e.facts.atLevel), ctx, levelsOf);
  return [...withLegs(through, envs), ...equipmentLast(envs, through).filter((e) => e.facts.atLevel && !e.facts.service.leg).map((e) => e.serviceId)];
}

function orderThrough(envs: Envelope[], ctx: EngineContext, levelsOf?: Map<string, string[]>): string[] {
  const n = envs.length;
  const items = envs.map((e) => ({ id: e.serviceId, envelope: e }));
  const clash = items.map((p) => items.map((q) => p !== q && mustNotTouch(ctx, p, q)));
  // Each distinct set of services present on a level, as a mask over items.
  const allLevels = [...new Set(envs.flatMap((e) => levelsOf?.get(e.serviceId) ?? []))];
  const masks = allLevels.length
    ? [...new Set(allLevels.map((lv) => items.map((it) => (levelsOf?.get(it.id)?.includes(lv) ? '1' : '0')).join('')))].map((m) => [...m].map((c) => c === '1'))
    : [items.map(() => true)];
  const conflicts = (o: number[]) => {
    let k = 0;
    for (const mask of masks) {
      const seq = o.filter((i) => mask[i]);
      for (let i = 1; i < seq.length; i++) if (clash[seq[i - 1]!]![seq[i]!]) k++;
    }
    return k;
  };
  const displacement = (o: number[]) => o.reduce((k, v, i) => k + Math.abs(v - i), 0);
  const start = items.map((_, i) => i);
  if (!conflicts(start)) return envs.map((e) => e.serviceId);

  let best = start;
  if (n <= EXHAUSTIVE_ORDER_LIMIT) {
    const weight = n * n + 1;
    let bestScore = conflicts(start) * weight;
    const used = new Array<boolean>(n).fill(false);
    const cur: number[] = [];
    const walk = () => {
      if (cur.length === n) {
        const score = conflicts(cur) * weight + displacement(cur);
        if (score < bestScore) {
          bestScore = score;
          best = [...cur];
        }
        return;
      }
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        used[i] = true;
        cur.push(i);
        walk();
        cur.pop();
        used[i] = false;
      }
    };
    walk();
  } else {
    best = [...start];
    for (let guard = 0; guard < n * n && conflicts(best); guard++) {
      let moved = false;
      for (let i = 0; i < n && !moved; i++) for (let j = 0; j < n && !moved; j++) {
        if (i === j) continue;
        const trial = [...best];
        const [x] = trial.splice(j, 1);
        trial.splice(i, 0, x!);
        if (conflicts(trial) < conflicts(best)) {
          best = trial;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  return best.map((i) => envs[i]!.serviceId);
}

/** Annex B: for each duct, the access choice that needs the least row length. */
export function chooseAnnexForRow(envs: Envelope[], ctx: EngineContext, base?: ClearanceOptions): Map<string, AnnexChoice> {
  const out = new Map<string, AnnexChoice>();
  for (const e of envs) {
    if (e.form !== 'duct') continue;
    let best: { c: AnnexChoice; len: number } | undefined;
    for (const c of annexChoices(e, ctx)) {
      const opts: ClearanceOptions = { ...base, ductCheck: 'annex-b', annex: new Map([[e.serviceId, c]]) };
      const len = neededGap(wallRequirements(e, 'left', ctx, opts), 'rec') + neededGap(wallRequirements(e, 'right', ctx, opts), 'rec');
      if (!best || len < best.len) best = { c, len };
    }
    if (best) out.set(e.serviceId, best.c);
  }
  return out;
}

export interface RowLayout {
  placed: PlacedService[];
  /** Length of wall the services need, gaps included. */
  rowLength: number;
  depth: number;
  /** Plain-English build-up of the row and depth. */
  why: string[];
}

function fmt(n: number): string {
  return String(Math.round(n));
}

export function rowLayout(envs: Envelope[], order: string[], levelsOf: Map<string, string[]>, ctx: EngineContext, opts: ClearanceOptions, level: Level): RowLayout {
  const byId = new Map(envs.map((e) => [e.serviceId, e]));
  const row = order.map((id) => byId.get(id)!);
  const placed: PlacedService[] = [];
  const why: string[] = [];
  if (!row.length) return { placed, rowLength: 0, depth: 0, why: ['No services yet.'] };
  const ruleList = (reqs: ReturnType<typeof wallRequirements>) => {
    const g = neededGap(reqs, level);
    const gov = reqs.filter((r) => (level === 'rec' ? (r.rec ?? r.prac) : r.fixed ? (r.rec ?? r.prac) : (r.prac ?? r.rec)) === g).map((r) => r.ruleId);
    return gov.length ? ` (${[...new Set(gov)].join(', ')})` : '';
  };

  let x = 0;
  let depth = 0;
  const parts: string[] = [];
  row.forEach((e, i) => {
    if (i === 0) {
      const reqs = wallRequirements(e, 'left', ctx, opts);
      const g = neededGap(reqs, level);
      x += g;
      parts.push(`wall gap ${fmt(g)}${ruleList(reqs)}`);
    }
    const back = wallRequirements(e, 'back', ctx, opts);
    const frontReqs = wallRequirements(e, 'front', ctx, opts);
    const gb = neededGap(back, level);
    const gf = neededGap(frontReqs, level);
    placed.push(place(e, x + half(e.outer.w), gb + half(e.outer.d), levelsOf.get(e.serviceId) ?? []));
    x += e.outer.w;
    parts.push(`${e.serviceId} ${fmt(e.outer.w)}`);
    const need = gb + e.outer.d + gf;
    if (need > depth) {
      depth = need;
      why[1] = `Depth ${fmt(need)} = back gap ${fmt(gb)}${ruleList(back)} + ${e.serviceId} ${fmt(e.outer.d)} + gap to door line ${fmt(gf)}${ruleList(frontReqs)}.`;
    }
    const next = row[i + 1];
    if (next) {
      const reqs = pairRequirements(e, 'right', next, ctx, opts);
      const g = neededGap(reqs, level);
      x += g;
      parts.push(`gap ${fmt(g)}${ruleList(reqs)}`);
    } else {
      const reqs = wallRequirements(e, 'right', ctx, opts);
      const g = neededGap(reqs, level);
      x += g;
      parts.push(`wall gap ${fmt(g)}${ruleList(reqs)}`);
    }
  });
  why[0] = `Row length ${fmt(x)} = ${parts.join(' + ')}.`;
  return { placed, rowLength: x, depth, why };
}

/** Gap needed at a level between two placed services along the plan axis between them. */
function pairGap(a: PlacedService, planFaceA: 'right' | 'front', b: PlacedService, ctx: EngineContext, opts: ClearanceOptions, level: Level): number {
  const fb = planFaceA === 'right' ? 'left' : 'back';
  return neededGap(pairRequirements(a.envelope, localFace(a, planFaceA), b.envelope, ctx, opts, localFace(b, fb)), level);
}

/** Gap needed at a level between a placed service's plan face and the wall (or door line) it looks at. */
function wallGap(p: PlacedService, planFace: 'left' | 'right' | 'back' | 'front', ctx: EngineContext, opts: ClearanceOptions, level: Level): number {
  return neededGap(wallRequirements(p.envelope, localFace(p, planFace), ctx, opts), level);
}

export interface SidesLayout extends RowLayout {
  width: number;
  /** Services on the left wall, then the right wall (back to front). */
  left: string[];
  right: string[];
}

/**
 * Walk-in riser, decision D60: services on the two side walls, each facing a
 * central walkway, running from the back wall towards the door. The sequence
 * (list or grouped order) is split in two where the two walls come out most
 * nearly equal; the first part goes on the left wall. Depth = the longer wall;
 * width = what each wall's services stand off their wall, plus the walkway
 * between the services that face each other (or to the far wall).
 */
export function sidesLayout(envs: Envelope[], order: string[], levelsOf: Map<string, string[]>, ctx: EngineContext, opts: ClearanceOptions, level: Level): SidesLayout {
  const byId = new Map(envs.map((e) => [e.serviceId, e]));
  const seq = order.map((id) => byId.get(id)!);
  if (!seq.length) return { placed: [], rowLength: 0, depth: 0, width: 0, why: ['No services yet.'], left: [], right: [] };

  // Lay one wall's services from the back wall towards the door: centre positions along y and the length used.
  const column = (list: Envelope[], wall: ServiceWall) => {
    const ys: number[] = [];
    let y = 0;
    const parts: string[] = [];
    list.forEach((e, i) => {
      const probe = place(e, 0, 0, [], wall);
      if (i === 0) {
        const g = wallGap(probe, 'back', ctx, opts, level);
        y += g;
        parts.push(`back wall gap ${fmt(g)}`);
      }
      ys.push(y + half(e.outer.w));
      y += e.outer.w;
      parts.push(`${e.serviceId} ${fmt(e.outer.w)}`);
      const next = list[i + 1];
      if (next) {
        const g = pairGap(probe, 'front', place(next, 0, 0, [], wall), ctx, opts, level);
        y += g;
        parts.push(`gap ${fmt(g)}`);
      } else {
        const g = wallGap(probe, 'front', ctx, opts, level);
        y += g;
        parts.push(`gap to the front wall ${fmt(g)}`);
      }
    });
    return { ys, length: y, parts };
  };

  let best: { k: number; len: number } | undefined;
  for (let k = 1; k <= seq.length; k++) {
    const len = Math.max(column(seq.slice(0, k), 'left').length, column(seq.slice(k), 'right').length);
    if (!best || len < best.len) best = { k, len };
  }
  const L = seq.slice(0, best!.k);
  const Rt = seq.slice(best!.k);
  const cl = column(L, 'left');
  const cr = column(Rt, 'right');
  const depth = Math.max(cl.length, cr.length);

  // Stand-off from each wall (the service's own back gap), then the walkway between facing fronts.
  const stand = (e: Envelope, wall: ServiceWall) => neededGap(wallRequirements(e, 'back', ctx, opts), level) + e.outer.d;
  const lp = L.map((e, i) => place(e, neededGap(wallRequirements(e, 'back', ctx, opts), level) + half(e.outer.d), cl.ys[i]!, levelsOf.get(e.serviceId) ?? [], 'left'));
  let width = 0;
  let widthWhy = '';
  const consider = (w: number, text: string) => {
    if (w > width) {
      width = w;
      widthWhy = text;
    }
  };
  const span = (p: { outer: { y: number; d: number } }) => [p.outer.y, p.outer.y + p.outer.d] as const;
  const rProbe = Rt.map((e, i) => place(e, 0, cr.ys[i]!, [], 'right'));
  L.forEach((e, i) => {
    const across = rProbe.filter((q) => span(q)[0] < span(lp[i]!)[1] && span(lp[i]!)[0] < span(q)[1]);
    if (!across.length) consider(stand(e, 'left') + neededGap(wallRequirements(e, 'front', ctx, opts), level), `${e.serviceId} ${fmt(stand(e, 'left'))} off the left wall + ${fmt(neededGap(wallRequirements(e, 'front', ctx, opts), level))} in front`);
    for (const q of across) {
      const g = neededGap(pairRequirements(e, 'front', q.envelope, ctx, opts, 'front'), level);
      consider(stand(e, 'left') + g + stand(q.envelope, 'right'), `${e.serviceId} ${fmt(stand(e, 'left'))} off the left wall + walkway ${fmt(g)} + ${q.id} ${fmt(stand(q.envelope, 'right'))} off the right wall`);
    }
  });
  Rt.forEach((e, i) => {
    const across = lp.filter((q) => span(q)[0] < span(rProbe[i]!)[1] && span(rProbe[i]!)[0] < span(q)[1]);
    if (!across.length) consider(stand(e, 'right') + neededGap(wallRequirements(e, 'front', ctx, opts), level), `${e.serviceId} ${fmt(stand(e, 'right'))} off the right wall + ${fmt(neededGap(wallRequirements(e, 'front', ctx, opts), level))} in front`);
  });
  const rp = Rt.map((e, i) => place(e, width - neededGap(wallRequirements(e, 'back', ctx, opts), level) - half(e.outer.d), cr.ys[i]!, levelsOf.get(e.serviceId) ?? [], 'right'));
  return {
    placed: [...lp, ...rp],
    rowLength: depth,
    depth,
    width,
    left: L.map((e) => e.serviceId),
    right: Rt.map((e) => e.serviceId),
    why: [
      `Left wall ${fmt(cl.length)} = ${cl.parts.join(' + ')}.`,
      Rt.length ? `Right wall ${fmt(cr.length)} = ${cr.parts.join(' + ')}.` : 'Right wall: no services.',
      `Width ${fmt(width)} = ${widthWhy}.`,
    ],
  };
}

export interface FitOptions {
  /** Riser internal size; open = size mode (no far walls: grow instead of failing). */
  width: number;
  depth: number;
  open: boolean;
  /** Walls to put unlocked services on, in order of preference. */
  walls: ServiceWall[];
  /** Gap levels to try and whether to keep "not adjacent" pairs apart (default: recommended, then practical, then practical touching). */
  attempts?: [Level, boolean][];
  /** Also keep each new service's gap to the door line (spare capacity). */
  checkFront?: boolean;
  /** Wall to try first for a service (size mode: the wall the auto-layout gave it). */
  prefer?: Map<string, ServiceWall>;
}

/**
 * Locked services stay where they are; the rest go in the first place along
 * the walls where they fit (recommended gaps, then practical), keeping "not
 * adjacent" pairs apart where possible. Side walls are filled shorter-first.
 */
export function fitLayout(
  envs: Envelope[],
  positions: Map<string, { x: number; y: number; wall?: ServiceWall }>,
  levelsOf: Map<string, string[]>,
  ctx: EngineContext,
  opts: ClearanceOptions,
  fit: FitOptions,
): { placed: PlacedService[]; unplaced: string[] } {
  const placed: PlacedService[] = [];
  const unplaced: string[] = [];
  const { width: W, depth: D, open } = fit;
  for (const e of envs) {
    const p = positions.get(e.serviceId);
    if (p) placed.push({ ...place(e, p.x, p.y, levelsOf.get(e.serviceId) ?? [], p.wall ?? 'back'), locked: true });
  }
  const attempts: [Level, boolean][] = fit.attempts ?? [
    ['rec', true],
    ['prac', true],
    ['prac', false],
  ];
  for (const e of envs) {
    if (positions.has(e.serviceId)) continue;
    const lv = levelsOf.get(e.serviceId) ?? [];
    // Shorter side wall first, so two side walls fill evenly.
    const reach = (w: ServiceWall) => Math.max(0, ...placed.filter((q) => q.wall === w).map((q) => q.outer.y + q.outer.d));
    const pref = fit.prefer?.get(e.serviceId);
    const walls = [...fit.walls].sort((a, b) => (pref && (a === pref || b === pref) ? (a === pref ? -1 : 1) : a === 'back' || b === 'back' ? 0 : reach(a) - reach(b)));
    let done = false;
    for (const [level, avoid] of attempts) {
      for (const wall of walls) {
        for (const trial of candidates(e, wall, lv, placed, level)) {
          if (fits(trial, level, avoid)) {
            placed.push(trial);
            done = true;
            break;
          }
        }
        if (done) break;
      }
      if (done) break;
    }
    if (done) continue;
    const wall = walls[0] ?? 'back';
    if (open) {
      // Size mode: past everything on that wall.
      const probe = place(e, 0, 0, lv, wall);
      const end = wall === 'back' ? Math.max(0, ...placed.map((q) => q.outer.x + q.outer.w)) : Math.max(0, ...placed.map((q) => q.outer.y + q.outer.d));
      const along = end + half(wall === 'back' ? probe.outer.w : probe.outer.d) + wallGap(probe, wall === 'back' ? 'left' : 'back', ctx, opts, 'rec');
      placed.push(at(e, wall, along, lv, 'rec'));
      continue;
    }
    // Doesn't fit: put it after the last service so the clash shows on the plan.
    const end = Math.max(0, ...placed.map((q) => (wall === 'back' ? q.outer.x + q.outer.w : q.outer.y + q.outer.d)));
    const probe = place(e, 0, 0, lv, wall);
    placed.push(at(e, wall, end + half(wall === 'back' ? probe.outer.w : probe.outer.d), lv, 'rec'));
    unplaced.push(e.serviceId);
  }
  return { placed, unplaced };

  /** A service against a wall with its centre `along` it (x on the back wall, y on a side wall), at its back gap. */
  function at(e: Envelope, wall: ServiceWall, along: number, lv: string[], level: Level): PlacedService {
    const off = neededGap(wallRequirements(e, 'back', ctx, opts), level === 'prac' && wall !== 'back' ? 'prac' : 'rec') + half(e.outer.d);
    if (wall === 'back') return place(e, along, off, lv, wall);
    return place(e, wall === 'left' ? off : W - off, along, lv, wall);
  }

  function candidates(e: Envelope, wall: ServiceWall, lv: string[], items: PlacedService[], level: Level): PlacedService[] {
    const probe = at(e, wall, 0, lv, level);
    const len = wall === 'back' ? probe.outer.w : probe.outer.d;
    if (wall === 'back') {
      const starts = [wallGap(probe, 'left', ctx, opts, level), ...items.map((q) => q.outer.x + q.outer.w + pairGap(q, 'right', probe, ctx, opts, level))];
      return starts.sort((a, b) => a - b).map((x0) => at(e, wall, x0 + half(len), lv, level));
    }
    const starts = [wallGap(probe, 'back', ctx, opts, level), ...items.map((q) => q.outer.y + q.outer.d + pairGap(q, 'front', probe, ctx, opts, level))];
    return starts.sort((a, b) => a - b).map((y0) => at(e, wall, y0 + half(len), lv, level));
  }

  function fits(trial: PlacedService, level: Level, avoid: boolean): boolean {
    const r = trial.outer;
    if (r.x < 0 || r.y < 0) return false;
    if (!open) {
      // The far end of its wall: the right-hand wall (back-wall row) or the door line (side walls).
      if (trial.wall === 'back' && !atLeast(W - (r.x + r.w), wallGap(trial, 'right', ctx, opts, level))) return false;
      if (trial.wall !== 'back' && !atLeast(D - (r.y + r.d), wallGap(trial, 'front', ctx, opts, level))) return false;
    }
    const ok = placed.every((q) => {
      const ox = overlapX(q.outer, r);
      const oy = overlapY(q.outer, r);
      if (ox && oy) return false;
      if (oy) {
        const [a, b] = q.outer.x <= r.x ? [q, trial] : [trial, q];
        return atLeast(b.outer.x - (a.outer.x + a.outer.w), pairGap(a, 'right', b, ctx, opts, level));
      }
      if (ox) {
        const [a, b] = q.outer.y <= r.y ? [q, trial] : [trial, q];
        return atLeast(b.outer.y - (a.outer.y + a.outer.d), pairGap(a, 'front', b, ctx, opts, level));
      }
      return true;
    });
    if (!ok) return false;
    // A side-wall service's front looks across the riser: keep its working space to the far wall when nothing is opposite.
    if (trial.wall !== 'back' || (!open && fit.checkFront)) {
      const face = trial.wall === 'left' ? 'right' : trial.wall === 'right' ? 'left' : 'front';
      const across = wallFacings([...placed, trial], W, D).find((w) => w.s === trial && w.face === face);
      if (across && !atLeast(across.gap, wallGap(trial, face, ctx, opts, level))) return false;
    }
    if (avoid && facingPairs([...placed, trial]).some((f) => !f.clash && !acrossWalkway(f) && (f.a === trial || f.b === trial) && mustNotTouch(ctx, f.a, f.b))) return false;
    return true;
  }
}

/**
 * Size mode with locked services: the internal size the layout needs - every
 * service face that sees the right-hand wall or the door line, plus the gap it
 * needs there. The left-hand and back walls stay where they are (x = 0, y = 0).
 */
export function boundingSize(placed: PlacedService[], ctx: EngineContext, opts: ClearanceOptions, level: Level): { width: number; depth: number; why: string[] } {
  const big = Number.MAX_SAFE_INTEGER;
  let width = 0;
  let depth = 0;
  const why = ['', ''];
  for (const w of wallFacings(placed, big, big)) {
    const r = w.s.outer;
    if (w.face === 'right') {
      const g = wallGap(w.s, 'right', ctx, opts, level);
      if (r.x + r.w + g > width) {
        width = r.x + r.w + g;
        why[0] = `Width ${fmt(width)} = ${w.s.id} right-hand side at ${fmt(r.x + r.w)} + ${fmt(g)} to the wall.`;
      }
    }
    if (w.face === 'front') {
      const g = wallGap(w.s, 'front', ctx, opts, level);
      if (r.y + r.d + g > depth) {
        depth = r.y + r.d + g;
        why[1] = `Depth ${fmt(depth)} = ${w.s.id} front at ${fmt(r.y + r.d)} + ${fmt(g)} to the door line.`;
      }
    }
  }
  return { width: Math.ceil(width), depth: Math.ceil(depth), why };
}
