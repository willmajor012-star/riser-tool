/**
 * Run every Phase 1 check on one riser (SPEC 6, 7): envelopes, arrangement,
 * wall and service gaps, combinations, front access, reach (ACC-10), double
 * banking, future allowance, and the riser size (size mode) or fit (check mode).
 * Checks run for each distinct set of services up the building (GEN-03).
 */
import type { Project, Riser } from '../project/schema.ts';
import type { AnnexChoice, ClearanceOptions, Face } from './clearances.ts';
import { annexChoices, neededGap, ownRequirements, pairRequirements, wallRequirements } from './clearances.ts';
import { combinationResults } from './combinations.ts';
import type { EngineContext } from './context.ts';
import { envelopeOf } from './envelope.ts';
import { depthBehindDoor, facingPairs, inside, wallFacings } from './geometry.ts';
import { checkLayout, chooseAnnexForRow, orderRow, rowLayout } from './layout.ts';
import { PERCENT } from './num.ts';
import { fireResults, slabOpenings } from './fire.ts';
import { refrigerantResults, ventilationResults } from './special.ts';
import { evaluate, tierOf, worst } from './tiers.ts';
import type { CheckResult, Envelope, LevelPlan, PlacedService, Rect, RiserResult, Tier } from './types.ts';
import { verticalResults } from './vertical.ts';
import { walkInResults } from './walkin.ts';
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
    of.set(s.id, riserLevels.filter((id) => all.indexOf(id) >= lo && all.indexOf(id) <= hi));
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
      for (const w of walls.filter((x) => x.s === s)) for (const r of wallRequirements(s.envelope, w.face, ctx, opts)) tiers.push(tierOf(w.gap, r));
      for (const f of facing.filter((x) => x.a === s || x.b === s)) {
        const face: Face = f.a === s ? f.faceA : f.faceA === 'right' ? 'left' : 'back';
        const other = f.a === s ? f.b : f.a;
        for (const r of ownRequirements(s.envelope, face, other.envelope, ctx, opts)) tiers.push(tierOf(f.gap, r));
      }
      const t = TIER_ORDER.indexOf(worst(tiers));
      if (!best || t > best.t) best = { c, t };
    }
    if (best) out.set(s.id, best.c);
  }
  return out;
}

export function runRiser(project: Project, riser: Riser, ctx: EngineContext): RiserResult {
  const R = ctx.rules;
  const results = new Results();
  const { riserLevels, of, problems } = serviceLevels(project, riser);
  const allEnvs = riser.services.map((s) => envelopeOf(s, ctx));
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

  if (mode === 'size') {
    order = orderRow(envs, ctx, of);
    const rec = rowLayout(envs, order, of, ctx, opts, 'rec');
    const prac = rowLayout(envs, order, of, ctx, opts, 'prac');
    const grow = (len: number) => Math.ceil(len + (len * future) / PERCENT);
    width = grow(rec.rowLength);
    depth = Math.ceil(rec.depth);
    placed = rec.placed;
    practicalPlaced = prac.placed;
    sizeRecommended = { width, depth };
    sizePractical = { width: grow(prac.rowLength), depth: Math.ceil(prac.depth) };
    if (width > rec.rowLength) futureZone = { x: rec.rowLength, y: 0, w: width - rec.rowLength, d: depth };
    if (sizePractical.width > prac.rowLength) practicalFutureZone = { x: prac.rowLength, y: 0, w: sizePractical.width - prac.rowLength, d: sizePractical.depth };
    const sizeWhy = [
      ...rec.why,
      `Future allowance ${fmt(future)}% of ${fmt(rec.rowLength)} added along the wall (GEN-02, decision D16): width ${fmt(width)}.`,
      `Squeezed to practical minimums: ${fmt(sizePractical.width)} x ${fmt(sizePractical.depth)} (${prac.why[0] ?? ''}).`,
    ];
    results.add({ key: 'size', check: 'riser size', title: `Riser internal size needed: ${fmt(width)} wide x ${fmt(depth)} deep (squeezed: ${fmt(sizePractical.width)} x ${fmt(sizePractical.depth)})`, services: [], levels: riserLevels, achieved: width, unit: 'mm', tier: 'info', ruleIds: ['GEN-02', 'GEN-04'], sources: [], why: sizeWhy });
    if (riser.maxWidth || riser.maxDepth) {
      const fits = (s: { width: number; depth: number }) => (!riser.maxWidth || s.width <= riser.maxWidth) && (!riser.maxDepth || s.depth <= riser.maxDepth);
      const limit = `${riser.maxWidth ? fmt(riser.maxWidth) : 'any'} x ${riser.maxDepth ? fmt(riser.maxDepth) : 'any'}`;
      const tier: Tier = fits(sizeRecommended) ? 'green' : fits(sizePractical) ? 'amber' : 'red';
      const title = tier === 'green' ? `Fits the architect's limit (${limit})` : tier === 'amber' ? `Fits the architect's limit (${limit}) only if squeezed to practical minimums` : `Doesn't fit the architect's limit (${limit}): needs ${fmt(sizePractical.width)} x ${fmt(sizePractical.depth)} even when squeezed`;
      results.add({ key: 'fit', check: 'fit', title, services: [], levels: riserLevels, unit: 'mm', tier, ruleIds: [], sources: [], note: tier === 'amber' ? 'See the amber items for what squeezing costs.' : undefined, why: [`Needed: ${fmt(width)} x ${fmt(depth)} at recommended values, ${fmt(sizePractical.width)} x ${fmt(sizePractical.depth)} at practical minimums.`] });
    }
  } else {
    width = riser.width!;
    depth = riser.depth!;
    const positions = new Map(riser.services.filter((s) => s.position).map((s) => [s.id, s.position!]));
    const laid = checkLayout(envs, positions, of, width, ctx, opts);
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
      why: unplaced.length ? [`No place along the back wall leaves the practical minimum gaps for: ${unplaced.join(', ')}.`] : [],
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
      const ev = evaluate(f.gap, pairRequirements(f.a.envelope, f.faceA, f.b.envelope, ctx, opts));
      results.add({ key: `gap:${f.a.id}:${f.b.id}`, check: 'service gap', title: `${f.a.id} to ${f.b.id}${f.faceA === 'front' ? ' (in front)' : ''}`, services: [f.a.id, f.b.id], levels: cfg.levels, achieved: f.gap, ...ev, unit: 'mm' });
    }
    for (const w of wallFacings(items, width, depth)) {
      const reqs = wallRequirements(w.s.envelope, w.face, ctx, opts);
      if (!reqs.length) continue;
      const ev = evaluate(w.gap, reqs);
      results.add({ key: `wall:${w.s.id}:${w.face}`, check: 'wall gap', title: `${w.s.id} to ${FACE_NAME[w.face]}`, services: [w.s.id], levels: cfg.levels, achieved: w.gap, ...ev, unit: 'mm' });
    }
    for (const c of combinationResults(items, facing, cfg.levels, ctx)) results.add(c);

    // Double banking (GEN-04) and tool access to rear services (GEN-01)
    const rear = facing.filter((f) => !f.clash && f.faceA === 'front');
    if (R.isActive('GEN-04')) {
      const g = R.get('GEN-04').rule;
      results.add(
        rear.length
          ? { key: 'gen04', check: 'double banking', title: `Double banked: ${[...new Set(rear.map((f) => f.a.id))].join(', ')} behind ${[...new Set(rear.map((f) => f.b.id))].join(', ')}`, services: [...new Set(rear.flatMap((f) => [f.a.id, f.b.id]))], levels: cfg.levels, unit: '-', tier: 'amber', ruleIds: ['GEN-04'], sources: [], note: `${g.practical.text}. ${g.note}`, why: [`GEN-04: ${g.rule}.`] }
          : { key: 'gen04', check: 'double banking', title: 'Single row: every service can be removed without disturbing another', services: [], levels: cfg.levels, unit: '-', tier: 'green', ruleIds: ['GEN-04'], sources: [], why: [`GEN-04: ${g.rule}.`] },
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
  if (riser.access === 'walk-in') {
    const fronts = wallFacings(placed, width, depth).filter((w) => w.face === 'front');
    if (fronts.length) {
      const narrow = fronts.reduce((a, b) => (b.gap < a.gap ? b : a));
      const tiers = fronts.map((w) => evaluate(w.gap, wallRequirements(w.s.envelope, 'front', ctx, opts)).tier);
      walkInZone = { depth: narrow.gap, tier: worst(tiers) };
    }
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
      const backRow = [...placed].filter((p) => wallFacings(placed, width, depth).some((w) => w.s === p && w.face === 'back')).sort((a, b) => a.outer.x - b.outer.x);
      if (backRow.length) {
        let need = neededGap(wallRequirements(backRow[0]!.envelope, 'left', ctx, opts), 'rec');
        backRow.forEach((p, i) => {
          need += p.outer.w;
          const next = backRow[i + 1];
          need += next ? neededGap(pairRequirements(p.envelope, 'right', next.envelope, ctx, opts), 'rec') : neededGap(wallRequirements(p.envelope, 'right', ctx, opts), 'rec');
        });
        const spare = width - need;
        const pct = need > 0 ? (spare / need) * PERCENT : 0;
        const ev = evaluate(pct, [futureReq]);
        results.add({ key: 'future', check: 'future allowance', title: `Spare wall length ${fmt(spare)} = ${fmt(pct)}% of the ${fmt(need)} the services need at recommended gaps`, services: [], levels: riserLevels, achieved: pct, ...ev, unit: '%', why: [...ev.why, 'Spare capacity per service size (e.g. "one more 400 x 300 duct") comes in Phase 4.'] });
      }
    }
  }

  // Drainage rodding access (PIP-10)
  const drains = envs.filter((e) => e.facts.classes.includes('drainage')).map((e) => e.serviceId);
  if (drains.length && R.isActive('PIP-10')) {
    results.add({ key: 'pip10', check: 'drainage access', title: `Provide rodding access to ${drains.join(', ')}`, services: drains, levels: riserLevels, unit: '-', tier: 'info', ruleIds: ['PIP-10'], sources: [], why: [`PIP-10: ${R.get('PIP-10').rule.rule}.`] });
  }

  // Phase 3: walk-in and doors, fire, slab openings, vertical zones, refrigerant, ventilation.
  for (const r of walkInResults(project, riser, envs, width, riserLevels, ctx)) results.add(r);
  const cfgFacing = configs.map((cfg) => ({ levels: cfg.levels, facing: facingPairs(cfg.serviceIds.map((id) => byId.get(id)).filter((p): p is PlacedService => !!p)) }));
  for (const r of fireResults(riser, placed, cfgFacing, riserLevels, ctx)) results.add(r);
  const slab = slabOpenings(project, riser, placed, width, depth, riserLevels, ctx);
  for (const r of slab.results) results.add(r);
  const vertical = verticalResults(project, riser, placed, riserLevels, ctx);
  for (const r of vertical.results) results.add(r);
  for (const r of refrigerantResults(envs, of, ctx)) results.add(r);
  for (const r of ventilationResults(riser, envs, width, depth, riserLevels, ctx)) results.add(r);

  const list = results.list();
  const counts = Object.fromEntries(TIER_ORDER.map((t) => [t, list.filter((r) => r.tier === t).length])) as Record<Tier, number>;
  return {
    riserId: riser.id,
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
    configurations: configs,
    openings: slab.openings,
    zones: vertical.zones,
    results: list,
    counts,
    status: worst(list.map((r) => r.tier)),
  };
}
