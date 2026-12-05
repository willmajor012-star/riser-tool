/**
 * Walk-in risers and doors (SPEC 6.5): working space width (ACC-01), headroom
 * (ACC-03, ELE-07), door size (ACC-06) and swing (ACC-07), ladders (ACC-08),
 * door clash with tap-offs and boards (ELE-12), and the walk-in reminders
 * (ACC-09, ACC-11, FIR-17). The depth of the working space in front of each
 * service is checked as its gap to the door line (clearances-mep.ts).
 */
import type { Project, Riser } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import { fmt } from './envelope-base.ts';
import { groupBy, levelGeometry } from './levels.ts';
import { evaluate } from './tiers.ts';
import type { CheckResult, Envelope, Requirement } from './types.ts';

function sizeDims(ctx: EngineContext, id: string, field: 'recommended' | 'practical'): { label?: string; value: number }[] {
  const p = ctx.rules.get(id).rule[field].parsed;
  return p.kind === 'size' ? p.dims.filter((d): d is { label?: string; value: number } => typeof d.value === 'number') : [];
}

/** One dimension (by position) of a size rule such as "600 x 1800", as a requirement. */
function sizeRequirement(ctx: EngineContext, id: string, index: number, text: string): Requirement {
  const R = ctx.rules;
  const rec = sizeDims(ctx, id, 'recommended')[index]?.value ?? null;
  const prac = sizeDims(ctx, id, 'practical')[index]?.value ?? rec;
  const sources = [rec, prac].flatMap((v, i) => (v === null ? [] : [{ kind: 'rule' as const, ruleId: id, field: i ? ('practical' as const) : ('recommended' as const), value: v }]));
  const r = R.custom(id, rec, prac, sources, text);
  if (rec === null) r.needsValue = true;
  return r;
}

/**
 * In a walk-in riser, a gap at least the walk-in passageway's practical width
 * (ACC-02) is working space you can stand in: a service whose front looks
 * across it is not "behind" the other one (decision D67). Undefined otherwise.
 */
export function standInWidth(riser: Riser, ctx: EngineContext): number | undefined {
  if (riser.access !== 'walk-in' || !ctx.rules.isActive('ACC-02')) return undefined;
  const r = ctx.rules.requirement('ACC-02');
  return r.prac ?? r.rec ?? undefined;
}

export function walkInResults(project: Project, riser: Riser, envs: Envelope[], width: number, levels: string[], ctx: EngineContext, working: { length: number; along: 'across' | 'walls' } = { length: width, along: 'across' }): CheckResult[] {
  const workingLength = working.length;
  const R = ctx.rules;
  const out: CheckResult[] = [];
  const walkIn = riser.access === 'walk-in';
  const geo = levelGeometry(project);
  const boards = envs.filter((e) => e.form === 'panel' || e.form === 'busbar').map((e) => e.serviceId);
  const tapOffs = envs.filter((e) => e.form === 'busbar' || e.form === 'panel').map((e) => e.serviceId);
  const door = riser.door ?? {};

  if (walkIn) {
    // Width of the working space (ACC-01) and between the side walls at a ladder (ACC-08).
    if (R.isActive('ACC-01')) {
      const ev = evaluate(workingLength, [sizeRequirement(ctx, 'ACC-01', 0, `Clear working space ${R.get('ACC-01').rule.recommended.text}: width along the services (ACC-01)`)]);
      const title = working.along === 'walls' ? `Walk-in working space: ${fmt(workingLength)} long along the services` : workingLength === width ? `Walk-in working space: riser ${fmt(width)} wide` : `Walk-in working space: ${fmt(workingLength)} wide`;
      out.push({ key: 'acc01', check: 'walk-in space', title, services: [], levels, achieved: workingLength, ...ev, unit: 'mm' });
    }
    // Headroom at every level (ACC-03; ELE-07 where there are boards or tap-offs).
    const ids = ['ACC-03', ...(boards.length ? ['ELE-07'] : [])].filter((id) => R.isActive(id));
    for (const g of groupBy(levels, (id) => geo.get(id)?.clear ?? null)) {
      if (g.key === null || !ids.length) continue;
      const ev = evaluate(g.key, ids.map((id) => R.requirement(id, `${id}: ${R.get(id).rule.rule}`)));
      out.push({ key: `head:${g.key}`, check: 'headroom', title: `Headroom ${fmt(g.key)} (floor to underside of the slab above)`, services: [], levels: g.levels, achieved: g.key, ...ev, unit: 'mm' });
    }
    if (riser.ladderWidth !== undefined && R.isActive('ACC-08')) {
      const reqs = [R.requirement('ACC-08', 'Fixed ladder width (ACC-08)')];
      const ev = evaluate(riser.ladderWidth, reqs);
      out.push({ key: 'ladder', check: 'walk-in space', title: `Fixed ladder ${fmt(riser.ladderWidth)} wide`, services: [], levels, achieved: riser.ladderWidth, ...ev, unit: 'mm' });
      const sw = R.param('ACC-08', 'side_walls_min');
      if (sw) {
        const r = R.custom('ACC-08', sw.value, sw.value, [sw.source], 'Side walls at least this far apart at the ladder (ACC-08)');
        const e2 = evaluate(width, [r]);
        out.push({ key: 'ladder-walls', check: 'walk-in space', title: `Side walls ${fmt(width)} apart at the ladder`, services: [], levels, achieved: width, ...e2, unit: 'mm' });
      }
    }
    // Door size (ACC-06).
    if (R.isActive('ACC-06')) {
      for (const [i, what, v] of [
        [0, 'width', door.width],
        [1, 'height', door.height],
      ] as const) {
        const req = sizeRequirement(ctx, 'ACC-06', i, `Access opening ${what} into a walk-in riser (ACC-06: ${R.get('ACC-06').rule.recommended.text}, at least ${R.get('ACC-06').rule.practical.text})`);
        const ev = evaluate(v, [req]);
        out.push({ key: `door-${what}`, check: 'door', title: v === undefined ? `Door ${what}: not checked (enter the door ${what})` : `Door ${what} ${fmt(v)}`, services: [], levels, achieved: v, ...ev, unit: 'mm' });
      }
    }
    for (const id of ['ACC-11', 'FIR-17', 'ACC-09']) {
      if (R.isActive(id)) out.push({ key: `flag:${id}`, check: 'walk-in space', title: `Walk-in riser: ${R.get(id).rule.rule}`, services: [], levels, unit: '-', tier: 'info', ruleIds: [id], sources: [], why: [`${id}: ${R.get(id).rule.rule}. ${R.get(id).rule.note}`.trim()] });
    }
  }

  // Door swing (ACC-07): hinged, opening outwards.
  if (R.isActive('ACC-07')) {
    const rule = R.get('ACC-07').rule.rule;
    if (door.swing) {
      const ok = door.swing === 'out';
      out.push({ key: 'door-swing', check: 'door', title: ok ? 'Door hinged, opening outwards' : door.swing === 'in' ? 'Door opens inwards: should open outwards' : 'Sliding door: should be hinged, opening outwards', services: [], levels, unit: '-', tier: ok ? 'green' : 'red', ruleIds: ['ACC-07'], sources: [], note: ok ? undefined : 'Fixed: change the door.', why: [`ACC-07: ${rule}.`] });
    } else if (walkIn) {
      out.push({ key: 'door-swing', check: 'door', title: 'Door: hinged, opening outwards, openable from inside (enter the door swing to check)', services: [], levels, unit: '-', tier: 'info', ruleIds: ['ACC-07'], sources: [], why: [`ACC-07: ${rule}.`] });
    }
  }
  // Door clash with tap-off units and board doors (ELE-12).
  if (tapOffs.length && R.isActive('ELE-12')) {
    const rule = R.get('ELE-12').rule.rule;
    const clash = door.swing === 'in';
    out.push({
      key: 'ele12',
      check: 'door',
      title: clash ? `Door opens inwards over ${tapOffs.join(', ')}: it can clash with tap-off units or board doors` : `Keep the door clear of the tap-off units and board doors on ${tapOffs.join(', ')}`,
      services: tapOffs,
      levels,
      unit: '-',
      tier: clash ? 'red' : 'info',
      ruleIds: ['ELE-12'],
      sources: [],
      note: clash ? 'Fixed: hinge the door to open outwards.' : undefined,
      why: [`ELE-12: ${rule}.`],
    });
  }
  return out;
}
