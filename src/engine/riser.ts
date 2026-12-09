/**
 * Run every Phase 1 check on one riser (SPEC 6, 7): envelopes, arrangement,
 * wall and service gaps, combinations, front access, reach (ACC-10), double
 * banking, future allowance, and the riser size (size mode) or fit (check mode).
 * Checks run for each distinct set of services up the building (GEN-03).
 */
import type { Project, Riser, ServiceWall } from '../project/schema.ts';
import type { AnnexChoice, ClearanceOptions, Face } from './clearances.ts';
import { annexChoices, neededGap, ownRequirements, pairRequirements, wallRequirements } from './clearances.ts';
import { combinationResults, mustNotTouch } from './combinations.ts';
import type { EngineContext } from './context.ts';
import { envelopeOf } from './envelope.ts';
import { acrossWalkway, depthBehindDoor, facingPairs, inside, localFace, rearOf, walkInSpace, wallFacings } from './geometry.ts';
import type { Level } from './layout.ts';
import { baseOrder, boundingSize, linkParents, equipmentLast, chooseAnnexForRow, fitLayout, orderRow, rowLayout, sidesLayout } from './layout.ts';
import { PERCENT } from './num.ts';
import { fireResults, slabOpenings } from './fire.ts';
import { refrigerantResults, ventilationResults } from './special.ts';
import { evaluate, tierOf, worst } from './tiers.ts';
import type { CheckResult, Envelope, LevelPlan, PlacedService, Rect, RiserResult, Tier } from './types.ts';
import { verticalResults } from './vertical.ts';
import { withBranchLegs } from './legs.ts';
import { standInWidth, walkInResults } from './walkin.ts';
import { spareCapacity } from './spare.ts';
import { fitOffers } from './offers.ts';
import { applyCapacity } from './capacity.ts';
import { outlineResults } from './outline.ts';
import { TIER_ORDER } from './types.ts';

const FACE_NAME: Record<Face, string> = { left: 'left-hand wall', right: 'right-hand wall', back: 'back wall', front: 'door line' };

function fmt(n: number): string {
  return String(Math.round(n));
}

/** Which levels each service is on (between its first and last level, within the riser's levels). */
export function serviceLevels(project: Project, riser: Riser): { riserLevels: string[]; of: Map<string, string[]>; problems: string[] } {
  const all = project.levels.map((l) => l.id);
  const riserLevels = riser.levels?.length ? all.filter((id) => riser.levels!.includes(id)) : all;
  const of = new Map<string, string[]>();
  const problems: string[] = [];
  for (const s of riser.services) {
    let a = s.firstLevel ? all.indexOf(s.firstLevel) : 0;
    let b = s.lastLevel ? all.indexOf(s.lastLevel) : all.length - 1;
    if (a < 0 || b < 0) {
      problems.push(`${s.id}: first or last level isn't in the levels table.`);
      a = Math.max(a, 0);
      b = b < 0 ? all.length - 1 : b;
    }
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    const only = s.onLevels?.length ? s.onLevels : null;
    of.set(s.id, riserLevels.filter((id) => all.indexOf(id) >= lo && all.indexOf(id) <= hi && (!only || only.includes(id))));
  }
  return { riserLevels, of, problems };
}

function configurations(riserLevels: string[], order: string[], of: Map<string, string[]>): LevelPlan[] {
  const groups = new Map<string, LevelPlan>();
  for (const lv of riserLevels) {
    const ids = order.filter((id) => of.get(id)?.includes(lv));
    const k = ids.join('|');
    const g = groups.get(k);
    if (g) g.levels.push(lv);
    else groups.set(k, { levels: [lv], serviceIds: ids });
  }
  return [...groups.values()];
}

class Results {
  private map = new Map<string, CheckResult>();
  add(r: CheckResult): void {
    const e = this.map.get(r.key);
    if (!e) {
      this.map.set(r.key, r);
      return;
    }
    if (e.tier === r.tier && e.title === r.title) {
      e.levels = [...new Set([...e.levels, ...r.levels])];
      return;
    }
    let n = 1;
    while (this.map.has(`${r.key}#${n}`)) n++;
    this.map.set(`${r.key}#${n}`, { ...r, key: `${r.key}#${n}` });
  }
  list(): CheckResult[] {
    return [...this.map.values()];
  }
}

function envelopeResult(e: Envelope, levels: string[]): CheckResult {
  const tier: Tier = e.errors.length ? 'red' : e.missing.length ? 'needs-value' : 'info';
  const size = e.round ? `${fmt(e.outer.w)} dia` : `${fmt(e.outer.w)} x ${fmt(e.outer.d)}`;
  const title = e.errors.length ? `${e.serviceId}: ${e.errors.join(' ')}` : `${e.serviceId} overall envelope ${size}${e.missing.length ? ` - needs: ${e.missing.map((m) => `${m.what} (${m.ruleId})`).join('; ')}` : ''}`;
  return {
    key: `env:${e.serviceId}`,
    check: 'envelope',
    title,
    services: [e.serviceId],
    levels,
    achieved: e.outer.w,
    unit: 'mm',
    tier,
    ruleIds: [...new Set([...e.ruleIds, ...e.missing.map((m) => m.ruleId)])],
    sources: e.sources,
    why: e.why,
  };
}

/** Annex B in check mode: for each duct, the access choice that its actual gaps suit best. */
function chooseAnnexForPositions(items: PlacedService[], width: number, depth: number, ctx: EngineContext, base: ClearanceOptions): Map<string, AnnexChoice> {
  const out = new Map<string, AnnexChoice>();
  const walls = wallFacings(items, width, depth);
  const facing = facingPairs(items).filter((f) => !f.clash);
  for (const s of items) {
    if (s.envelope.form !== 'duct') continue;
    let best: { c: AnnexChoice; t: number } | undefined;
    for (const c of annexChoices(s.envelope, ctx)) {
      const opts: ClearanceOptions = { ...base, ductCheck: 'annex-b', annex: new Map([[s.id, c]]) };
      const tiers: Tier[] = [];
      for (const w of walls.filter((x) => x.s === s)) for (const r of wallRequirements(s.envelope, w.local, ctx, opts)) tiers.push(tierOf(w.gap, r));
      for (const f of facing.filter((x) => x.a === s || x.b === s)) {
        const [face, other, otherFace]: [Face, PlacedService, Face] = f.a === s ? [f.localA, f.b, f.localB] : [f.localB, f.a, f.localA];
        for (const r of ownRequirements(s.envelope, face, other.envelope, ctx, opts, otherFace)) tiers.push(tierOf(f.gap, r));
      }
      const t = TIER_ORDER.indexOf(worst(tiers));
      if (!best || t > best.t) best = { c, t };
    }
    if (best) out.set(s.id, best.c);
  }
  return out;
}

export interface RunOptions {
  /** Work out spare capacity (slower; skipped while dragging). Default true. */
  spare?: boolean;
}

export function runRiser(project: Project, given: Riser, ctx: EngineContext, run: RunOptions = {}): RiserResult {
  const R = ctx.rules;
  // Branches teed off at low level stand beside their main as legs of their own (D99).
  const input = withBranchLegs(given, (t) => ctx.types.get(t)?.form);
  const localOf = (p: PlacedService, plan: Face) => localFace(p, plan);
  const wallGapOf = (p: PlacedService, plan: Face) => neededGap(wallRequirements(p.envelope, localFace(p, plan), ctx, opts), 'rec');
  const results = new Results();
  const { riserLevels, of, problems } = serviceLevels(project, input);
  // Capacity to size (CAP-01, CAP-02): ducts and pipes given an airflow or flow but no size are sized first.
  const capacity = applyCapacity(input.services, of, ctx);
  const riser: Riser = { ...input, services: capacity.services };
  for (const r of capacity.results) results.add(r);
  const allEnvs = riser.services.map((s) => envelopeOf(s, ctx));
  linkParents(allEnvs);
  for (const e of allEnvs) results.add(envelopeResult(e, of.get(e.serviceId) ?? []));
  for (const p of problems) results.add({ key: `input:${p}`, check: 'fit', title: p, services: [], levels: riserLevels, unit: '-', tier: 'red', ruleIds: [], sources: [], why: [] });
  const envs = allEnvs.filter((e) => e.outer.w > 0 && e.outer.d > 0);

  const opts: ClearanceOptions = {
    ductCheck: riser.ductCheck,
    walkIn: riser.access === 'walk-in',
    fireStopped: riser.fireStrategy === 'fire-stopped',
    seals: riser.seals,
  };
  opts.annex = riser.ductCheck === 'annex-b' ? chooseAnnexForRow(envs, ctx, opts) : undefined;
  const futureReq = R.isActive('GEN-02') ? R.requirement('GEN-02') : null;
  const future = riser.futureAllowance ?? futureReq?.rec ?? 0;
  // Squeezed (D93): the practical future allowance, unless the riser gives its own.
  const futurePrac = riser.futureAllowance ?? futureReq?.prac ?? future;
  /** Lay the services out at practical minimums (D93): the plan, checks, openings and drawings all use the squeezed layout. */
  const squeeze = !!riser.squeeze;
  const pracOnly: [Level, boolean][] = [
    ['prac', true],
    ['prac', false],
  ];

  let width: number;
  let depth: number;
  let placed: PlacedService[];
  let order: string[];
  let futureZone: Rect | undefined;
  let practicalFutureZone: Rect | undefined;
  let sizeRecommended: RiserResult['sizeRecommended'];
  let sizePractical: RiserResult['sizePractical'];
  let practicalPlaced: PlacedService[] | undefined;
  let unplaced: string[] = [];
  const mode = riser.mode === 'check' && riser.width && riser.depth ? 'check' : 'size';
  if (riser.mode === 'check' && mode === 'size') {
    results.add({ key: 'input:size', check: 'fit', title: 'Check mode needs the existing riser width and depth: sized as new instead.', services: [], levels: riserLevels, unit: '-', tier: 'red', ruleIds: [], sources: [], why: [] });
  }

  // Arrangement (D60): services on the side walls need a walk-in riser.
  const standIn = standInWidth(riser, ctx);
  const sides = riser.arrangement === 'sides' && !!opts.walkIn;
  if (riser.arrangement === 'sides' && !opts.walkIn) {
    results.add({ key: 'arrangement', check: 'fit', title: 'Services on the side walls need a walk-in riser: laid out in one row on the back wall instead', services: [], levels: riserLevels, unit: '-', tier: 'info', ruleIds: ['GEN-04'], sources: [], why: ['Side-wall arrangement (decision D60) faces the services across a walkway, so it needs the riser type set to walk-in.'] });
  }
  const walls: ServiceWall[] = sides ? ['left', 'right'] : ['back'];
  const positions = new Map(riser.services.filter((s) => s.position).map((s) => [s.id, s.position!]));
  const listed = equipmentLast(baseOrder(envs, riser.order));

  if (mode === 'size') {
    order = orderRow(listed, ctx, of);
    const inOrder = order.map((id) => envs.find((e) => e.serviceId === id)!);
    const growBy = (pc: number) => (len: number) => Math.ceil(len + (len * pc) / PERCENT);
    const growLen = growBy(future);
    const growPrac = growBy(futurePrac);
    let rec: { width: number; depth: number; why: string[]; placed: PlacedService[] };
    let prac: { width: number; depth: number; why: string[]; placed: PlacedService[] };
    if (!positions.size) {
      if (sides) {
        rec = sidesLayout(envs, order, of, ctx, opts, 'rec');
        prac = sidesLayout(envs, order, of, ctx, opts, 'prac');
      } else {
        const r = rowLayout(envs, order, of, ctx, opts, 'rec');
        const p = rowLayout(envs, order, of, ctx, opts, 'prac');
        rec = { ...r, width: r.rowLength };
        prac = { ...p, width: p.rowLength };
      }
    } else {
      // Locked services stay put; the rest fit round them; the walls go where the layout needs them.
      const auto = sides ? sidesLayout(envs, order, of, ctx, opts, 'rec') : null;
      const big = Number.MAX_SAFE_INTEGER;
      const prefer = new Map<string, ServiceWall>([...(auto?.left ?? []).map((id): [string, ServiceWall] => [id, 'left']), ...(auto?.right ?? []).map((id): [string, ServiceWall] => [id, 'right'])]);
      const laid = fitLayout(inOrder, positions, of, ctx, opts, { width: auto ? auto.width : big, depth: big, open: true, walls, prefer, ...(squeeze ? { attempts: pracOnly } : {}) });
      const size = (level: Level) => ({ ...boundingSize(laid.placed, ctx, opts, level), placed: laid.placed });
      rec = size('rec');
      prac = size('prac');
      rec.why = [`${positions.size} locked service${positions.size === 1 ? '' : 's'} kept where placed; the others fitted round them.`, ...rec.why.filter(Boolean)];
    }
    // Future allowance along the walls the services use: the width for a back-wall row, the depth for side walls.
    const alongDepth = sides;
    sizeRecommended = alongDepth ? { width: Math.ceil(rec.width), depth: growLen(rec.depth) } : { width: growLen(rec.width), depth: Math.ceil(rec.depth) };
    sizePractical = alongDepth ? { width: Math.ceil(prac.width), depth: growPrac(prac.depth) } : { width: growPrac(prac.width), depth: Math.ceil(prac.depth) };
    const zone = (laid: { width: number; depth: number }, size: { width: number; depth: number }): Rect | undefined =>
      alongDepth ? (size.depth > laid.depth ? { x: 0, y: laid.depth, w: size.width, d: size.depth - laid.depth } : undefined) : size.width > laid.width ? { x: laid.width, y: 0, w: size.width - laid.width, d: size.depth } : undefined;
    // The layout in use: recommended, or squeezed when the riser is set to squeeze (D93).
    const main = squeeze ? prac : rec;
    const mainSize = squeeze ? sizePractical : sizeRecommended;
    width = mainSize.width;
    depth = mainSize.depth;
    placed = main.placed;
    practicalPlaced = prac.placed;
    futureZone = zone(main, mainSize);
    practicalFutureZone = zone(prac, sizePractical);
    const sizeWhy = [
      ...rec.why,
      alongDepth
        ? `Future allowance ${fmt(future)}% of ${fmt(rec.depth)} added along the side walls (GEN-02, decision D16): depth ${fmt(sizeRecommended.depth)}.`
        : `Future allowance ${fmt(future)}% of ${fmt(rec.width)} added along the wall (GEN-02, decision D16): width ${fmt(sizeRecommended.width)}.`,
      `Squeezed to practical minimums: ${fmt(sizePractical.width)} x ${fmt(sizePractical.depth)}${prac.why[0] ? ` (${prac.why[0]})` : ''}${futurePrac !== future ? `, with the practical future allowance ${fmt(futurePrac)}% (GEN-02)` : ''}.`,
      ...(squeeze ? ['This riser is laid out squeezed (D93): the plan, gaps, slab openings and drawings use the practical minimums.'] : []),
    ];
    // Incompatible pairs (the "not adjacent" rows) are kept apart in the layout: SEG-06's extra space (D21, D61).
    const apart = envs.some((e, i) => envs.slice(i + 1).some((f) => mustNotTouch(ctx, { id: e.serviceId, envelope: e }, { id: f.serviceId, envelope: f })));
    const seg06 = apart && R.isActive('SEG-06');
    if (seg06) sizeWhy.push(`SEG-06: ${R.get('SEG-06').rule.rule} - incompatible services are kept apart by putting other services between them, or across the walkway (decisions D21, D61).`);
    results.add({ key: 'size', check: 'riser size', title: squeeze ? `Riser internal size, squeezed: ${fmt(width)} wide x ${fmt(depth)} deep (at recommended: ${fmt(sizeRecommended.width)} x ${fmt(sizeRecommended.depth)})${sides ? ', services on both side walls' : ''}` : `Riser internal size needed: ${fmt(width)} wide x ${fmt(depth)} deep (squeezed: ${fmt(sizePractical.width)} x ${fmt(sizePractical.depth)})${sides ? ', services on both side walls' : ''}`, services: [], levels: riserLevels, achieved: width, unit: 'mm', tier: 'info', ruleIds: ['GEN-02', 'GEN-04', ...(seg06 ? ['SEG-06'] : [])], sources: [], why: sizeWhy });
    if (riser.maxWidth || riser.maxDepth) {
      const fits = (s: { width: number; depth: number }) => (!riser.maxWidth || s.width <= riser.maxWidth) && (!riser.maxDepth || s.depth <= riser.maxDepth);
      const limit = `${riser.maxWidth ? fmt(riser.maxWidth) : 'any'} x ${riser.maxDepth ? fmt(riser.maxDepth) : 'any'}`;
      const tier: Tier = fits(sizeRecommended) ? 'green' : fits(sizePractical) ? 'amber' : 'red';
      const title = tier === 'green' ? `Fits the architect's limit (${limit})` : tier === 'amber' ? `Fits the architect's limit (${limit}) only if squeezed to practical minimums` : `Doesn't fit the architect's limit (${limit}): needs ${fmt(sizePractical.width)} x ${fmt(sizePractical.depth)} even when squeezed`;
      results.add({ key: 'fit', check: 'fit', title, services: [], levels: riserLevels, unit: 'mm', tier, ruleIds: [], sources: [], note: tier === 'amber' ? 'See the amber items for what squeezing costs.' : undefined, why: [`Needed: ${fmt(sizeRecommended.width)} x ${fmt(sizeRecommended.depth)} at recommended values, ${fmt(sizePractical.width)} x ${fmt(sizePractical.depth)} at practical minimums.`] });
      // Options when it doesn't fit at recommended values (SPEC 6.3); not for a hand-placed layout.
      if (!positions.size && run.spare !== false) for (const r of fitOffers({ riser, envs, order, levelsOf: of, riserLevels, ctx, opts, future, sides, rec: sizeRecommended, prac: sizePractical })) results.add(r);
    }
  } else {
    width = riser.width!;
    depth = riser.depth!;
    // Services fit the given size (D94): recommended gaps where they fit; if some don't, the whole row at practical gaps.
    const tryFit = (attempts?: [Level, boolean][]) => fitLayout(listed, positions, of, ctx, opts, { width, depth, open: false, walls, ...(attempts ? { attempts } : {}) });
    let laid = tryFit(squeeze ? pracOnly : undefined);
    if (laid.unplaced.length && !squeeze) {
      const tight = tryFit(pracOnly);
      if (tight.unplaced.length < laid.unplaced.length) laid = tight;
    }
    placed = laid.placed;
    unplaced = laid.unplaced;
    order = [...placed].sort((a, b) => a.outer.x - b.outer.x).map((p) => p.id);
    if (riser.ductCheck === 'annex-b') opts.annex = chooseAnnexForPositions(placed, width, depth, ctx, opts);
    const outside = placed.filter((p) => !inside(p, width, depth)).map((p) => p.id);
    const bad = [...new Set([...unplaced, ...outside])];
    results.add({
      key: 'fit',
      check: 'fit',
      title: bad.length ? `Doesn't fit in the ${fmt(width)} x ${fmt(depth)} riser: ${bad.join(', ')}` : `All services sit inside the ${fmt(width)} x ${fmt(depth)} riser`,
      services: bad,
      levels: riserLevels,
      unit: 'mm',
      tier: bad.length ? 'red' : 'green',
      ruleIds: [],
      sources: [],
      why: unplaced.length ? [`No place along the ${sides ? 'side walls' : 'back wall'} leaves the practical minimum gaps for: ${unplaced.join(', ')}.`] : [],
    });
  }

  const configs = configurations(riserLevels, order, of);
  const byId = new Map(placed.map((p) => [p.id, p]));

  for (const cfg of configs) {
    const items = cfg.serviceIds.map((id) => byId.get(id)).filter((p): p is PlacedService => !!p);
    const facing = facingPairs(items);
    for (const f of facing) {
      if (f.clash) {
        results.add({ key: `gap:${f.a.id}:${f.b.id}`, check: 'service gap', title: `${f.a.id} and ${f.b.id} overlap`, services: [f.a.id, f.b.id], levels: cfg.levels, achieved: f.gap, unit: 'mm', tier: 'red', ruleIds: ['GEN-05'], sources: [], why: ['Their overall envelopes (GEN-05) overlap on plan.'] });
        continue;
      }
      const ev = evaluate(f.gap, pairRequirements(f.a.envelope, f.localA, f.b.envelope, ctx, opts, f.localB));
      results.add({ key: `gap:${f.a.id}:${f.b.id}`, check: 'service gap', title: `${f.a.id} to ${f.b.id}${acrossWalkway(f) ? ' (across the walkway)' : rearOf(f, standIn) ? ' (in front)' : ''}`, services: [f.a.id, f.b.id], levels: cfg.levels, achieved: f.gap, ...ev, unit: 'mm' });
    }
    for (const w of wallFacings(items, width, depth)) {
      const reqs = wallRequirements(w.s.envelope, w.local, ctx, opts);
      if (!reqs.length) continue;
      const ev = evaluate(w.gap, reqs);
      results.add({ key: `wall:${w.s.id}:${w.face}`, check: 'wall gap', title: `${w.s.id} to ${FACE_NAME[w.face]}`, services: [w.s.id], levels: cfg.levels, achieved: w.gap, ...ev, unit: 'mm' });
    }
    for (const c of combinationResults(items, facing, cfg.levels, ctx)) results.add(c);

    // Double banking (GEN-04) and tool access to rear services (GEN-01)
    const rear = facing.flatMap((f) => {
      const r = rearOf(f, standIn);
      return r ? [{ a: r.rear, b: r.front, gap: f.gap }] : [];
    });
    if (R.isActive('GEN-04')) {
      const g = R.get('GEN-04').rule;
      results.add(
        rear.length
          ? { key: 'gen04', check: 'double banking', title: `Double banked: ${[...new Set(rear.map((f) => f.a.id))].join(', ')} behind ${[...new Set(rear.map((f) => f.b.id))].join(', ')}`, services: [...new Set(rear.flatMap((f) => [f.a.id, f.b.id]))], levels: cfg.levels, unit: '-', tier: 'amber', ruleIds: ['GEN-04'], sources: [], note: `${g.practical.text}. ${g.note}`, why: [`GEN-04: ${g.rule}.`] }
          : { key: 'gen04', check: 'double banking', title: 'Single row: every service can be removed without disturbing another', services: [], levels: cfg.levels, unit: '-', tier: 'green', ruleIds: ['GEN-04'], sources: [], why: [`GEN-04: ${g.rule}.`, ...(standIn === undefined ? [] : [`Walk-in riser: a gap of ${fmt(standIn)} or more (walk-in passageway, ACC-02 practical) is working space, so a service facing across it is not behind the other one (decision D67).`])] },
      );
    }
    if (R.isActive('GEN-01')) {
      if (!rear.length) {
        results.add({ key: 'gen01', check: 'access to each service', title: 'Every service faces the door, so tool access (GEN-01) is from the door', services: [], levels: cfg.levels, unit: 'mm', tier: 'info', ruleIds: ['GEN-01'], sources: [], why: [`GEN-01: ${R.get('GEN-01').rule.rule}.`] });
      }
      for (const f of rear) {
        const ev = evaluate(f.gap, [R.requirement('GEN-01', `Tool space in front of ${f.a.id} (behind ${f.b.id})`)]);
        results.add({ key: `gen01:${f.a.id}:${f.b.id}`, check: 'access to each service', title: `Tool access to ${f.a.id} behind ${f.b.id}`, services: [f.a.id, f.b.id], levels: cfg.levels, achieved: f.gap, ...ev, unit: 'mm' });
      }
    }
  }

  // Front access zone outside the door (ACC-04, PIP-08, DUC-09)
  const hasPipes = envs.some((e) => e.form === 'pipe');
  const hasDucts = envs.some((e) => e.form === 'duct');
  let frontZone: RiserResult['frontZone'];
  let walkInZone: RiserResult['walkInZone'];
  let working: { length: number; along: 'across' | 'walls' } | undefined;
  if (riser.access === 'walk-in') {
    const zone = walkInSpace(placed, width, depth);
    const tiers: Tier[] = [];
    for (const w of wallFacings(placed, width, depth)) if (w.local === 'front') tiers.push(evaluate(w.gap, wallRequirements(w.s.envelope, 'front', ctx, opts)).tier);
    for (const f of facingPairs(placed)) if (acrossWalkway(f)) tiers.push(evaluate(f.gap, pairRequirements(f.a.envelope, 'front', f.b.envelope, ctx, opts, 'front')).tier);
    if (placed.length && zone) walkInZone = { ...zone, tier: worst(tiers) };
    // ACC-01 W runs along the services: across the riser for a back-wall row, along the walkway when most are on the side walls.
    const onSides = placed.filter((p) => p.wall !== 'back').length;
    if (zone) working = onSides > placed.length - onSides ? { length: zone.d, along: 'walls' } : { length: zone.w, along: 'across' };
  } else if (envs.length) {
    const ids = ['ACC-04', ...(hasPipes ? ['PIP-08'] : []), ...(hasDucts ? ['DUC-09'] : [])].filter((id) => R.isActive(id));
    const reqs = ids.map((id) => R.requirement(id, `${id}: ${R.get(id).rule.rule}`));
    const ev = evaluate(riser.frontZoneAvailable, reqs);
    const need = neededGap(reqs, 'rec');
    frontZone = { depth: need, tier: riser.frontZoneAvailable === undefined ? 'info' : ev.tier };
    results.add({
      key: 'front',
      check: 'front access zone',
      title: riser.frontZoneAvailable === undefined ? `Keep ${fmt(need)} clear outside the door (not checked: enter the clear depth available)` : `Clear zone outside the door: ${fmt(riser.frontZoneAvailable)} available`,
      services: [],
      levels: riserLevels,
      achieved: riser.frontZoneAvailable,
      ...ev,
      unit: 'mm',
    });
  }

  // Reach from the door line (ACC-10)
  if (riser.access !== 'walk-in' && placed.length && R.isActive('ACC-10')) {
    const deepest = placed.reduce((a, b) => (depthBehindDoor(b, depth) > depthBehindDoor(a, depth) ? b : a));
    const d = depthBehindDoor(deepest, depth);
    const ev = evaluate(d, [R.requirement('ACC-10', `Front face of ${deepest.id} behind the door line (decision D17)`)]);
    const type = ev.tier === 'red' ? 'walk-in riser needed' : 'front access works';
    results.add({ key: 'acc10', check: 'access reach', title: `Deepest service ${deepest.id}: front face ${fmt(d)} behind the door line - ${type}${riser.access === 'auto' ? ' (riser type: auto)' : ''}`, services: [deepest.id], levels: riserLevels, achieved: d, ...ev, unit: 'mm' });
  }

  // Future allowance (GEN-02)
  if (futureReq) {
    if (mode === 'size') {
      const ev = evaluate(future, [futureReq]);
      results.add({ key: 'future', check: 'future allowance', title: `Future allowance ${fmt(future)}% added to the width${riser.futureAllowance === undefined ? ' (rulebook default)' : ''}`, services: [], levels: riserLevels, achieved: future, ...ev, unit: '%' });
    } else {
      // Spare length along each wall the services use (back wall: across the riser; side walls: towards the door).
      let need = 0;
      let avail = 0;
      for (const wall of ['back', 'left', 'right'] as const) {
        const row = placed.filter((p) => p.wall === wall && wallFacings(placed, width, depth).some((w) => w.s === p && w.local === 'back'));
        if (!row.length) continue;
        const along = wall === 'back' ? (p: PlacedService) => p.outer.x : (p: PlacedService) => p.outer.y;
        row.sort((a, b) => along(a) - along(b));
        const [startFace, nextFace, endFace] = wall === 'back' ? (['left', 'right', 'right'] as const) : (['back', 'front', 'front'] as const);
        let n = wallGapOf(row[0]!, startFace);
        row.forEach((p, i) => {
          n += wall === 'back' ? p.outer.w : p.outer.d;
          const next = row[i + 1];
          n += next ? neededGap(pairRequirements(p.envelope, localOf(p, nextFace), next.envelope, ctx, opts, localOf(next, startFace)), 'rec') : wallGapOf(p, endFace);
        });
        need += n;
        avail += wall === 'back' ? width : depth;
      }
      if (need > 0) {
        const spare = avail - need;
        const pct = (spare / need) * PERCENT;
        const ev = evaluate(pct, [futureReq]);
        results.add({ key: 'future', check: 'future allowance', title: `Spare wall length ${fmt(spare)} = ${fmt(pct)}% of the ${fmt(need)} the services need at recommended gaps`, services: [], levels: riserLevels, achieved: pct, ...ev, unit: '%', why: [...ev.why, 'See "spare capacity" for what more would fit.'] });
      }
    }
  }

  // Drainage rodding access (PIP-10)
  const drains = envs.filter((e) => e.facts.classes.includes('drainage')).map((e) => e.serviceId);
  if (drains.length && R.isActive('PIP-10')) {
    results.add({ key: 'pip10', check: 'drainage access', title: `Provide rodding access to ${drains.join(', ')}`, services: drains, levels: riserLevels, unit: '-', tier: 'info', ruleIds: ['PIP-10'], sources: [], why: [`PIP-10: ${R.get('PIP-10').rule.rule}.`] });
  }

  // Phase 3: walk-in and doors, fire, slab openings, vertical zones, refrigerant, ventilation.
  for (const r of walkInResults(project, riser, envs, width, riserLevels, ctx, working)) results.add(r);
  // Outline check, Stage 1-2 (OUT-01 to OUT-03).
  for (const r of outlineResults(project, riser, riserLevels, envs.length || mode === 'check' ? { width, depth, existing: mode === 'check' } : null, ctx)) results.add(r);
  const cfgFacing = configs.map((cfg) => ({ levels: cfg.levels, facing: facingPairs(cfg.serviceIds.map((id) => byId.get(id)).filter((p): p is PlacedService => !!p)) }));
  for (const r of fireResults(riser, placed, cfgFacing, riserLevels, ctx)) results.add(r);
  const slab = slabOpenings(project, riser, placed, width, depth, riserLevels, ctx);
  for (const r of slab.results) results.add(r);
  const vertical = verticalResults(project, riser, placed, riserLevels, ctx);
  for (const r of vertical.results) results.add(r);
  for (const r of refrigerantResults(envs, of, ctx)) results.add(r);
  for (const r of ventilationResults(riser, envs, width, depth, riserLevels, ctx)) results.add(r);

  // Spare capacity (SPEC 6.10).
  const spare = run.spare === false ? { spare: [], results: [] } : spareCapacity({ placed, configs, riserLevels, width, depth, walls, ctx, opts });
  for (const r of spare.results) results.add(r);

  const list = results.list();
  const counts = Object.fromEntries(TIER_ORDER.map((t) => [t, list.filter((r) => r.tier === t).length])) as Record<Tier, number>;
  return {
    riserId: riser.id,
    sized: capacity.sized,
    mode,
    width,
    depth,
    sizeRecommended,
    sizePractical,
    services: placed,
    practicalServices: practicalPlaced,
    order,
    futureZone,
    practicalFutureZone,
    frontZone,
    walkInZone,
    spare: spare.spare,
    configurations: configs,
    openings: slab.openings,
    zones: vertical.zones,
    branches: vertical.branches,
    results: list,
    counts,
    status: worst(list.map((r) => r.tier)),
  };
}
