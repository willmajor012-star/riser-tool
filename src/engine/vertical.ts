/**
 * Vertical checks for the section view (SPEC 6.2, 6.6, 7): branch take-offs at
 * each floor (dampers FIR-04, valve sets VAL-01 to VAL-05, refrigerant branch
 * kits REF-10 / REF-11, busbar tap-offs ELE-10 / ELE-15), access panels
 * (DUC-23, DUC-24), pipe end zones (PIP-09), vertical duct supports
 * (DUC-22) and in-riser equipment heights (D76). Zones are measured up from each level's finished floor.
 */
import type { Project, Riser } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import { fmt } from './envelope-base.ts';
import { branchLevels, groupBy, levelGeometry, type LevelGeom } from './levels.ts';
import { evaluate } from './tiers.ts';
import type { CheckResult, PlacedService, Requirement, SectionZone, Tier, ValueSource } from './types.ts';

const M_TO_MM = 1000; // not-a-rule: unit conversion
const PANELS = 'duct_access_panels';

function sizeOf(text: string): number[] {
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

function list(levels: string[], geo: Map<string, LevelGeom>): string {
  const names = levels.map((id) => geo.get(id)?.name || id);
  return names.length > 3 ? `${names[0]} to ${names[names.length - 1]} (${names.length} levels)` : names.join(', '); // not-a-rule: how many level names to list
}

export function verticalResults(project: Project, riser: Riser, placed: PlacedService[], riserLevels: string[], ctx: EngineContext): { zones: SectionZone[]; results: CheckResult[] } {
  const R = ctx.rules;
  const geo = levelGeometry(project);
  const order = (ids: string[]) => [...ids].sort((a, b) => (geo.get(a)?.ffl ?? 0) - (geo.get(b)?.ffl ?? 0));
  const zones: SectionZone[] = [];
  const results: CheckResult[] = [];
  const add = (r: Omit<CheckResult, 'unit'> & { unit?: string }) => results.push({ unit: 'mm', ...r });
  const zone = (z: SectionZone) => zones.push(z);
  const valveRules = new Set<string>();

  for (const p of placed) {
    const e = p.envelope;
    const s = e.facts.service;
    const on = order(p.levels);
    if (!on.length) continue;
    const at = branchLevels(s, on);

    // Fire dampers at the branches: the damper must fit under the slab above (FIR-04).
    if (e.form === 'duct' && e.facts.damper && at.length && R.isActive('FIR-04')) {
      const h = s.branches?.branchHeight ?? Math.min(e.body.w, e.body.d);
      const f04 = R.requirement('FIR-04');
      const gap = f04.rec ?? 0;
      const hSrc: ValueSource[] = s.branches?.branchHeight ? [{ kind: 'input', serviceId: s.id, field: 'branchHeight', value: h }] : [];
      for (const g of groupBy(at, (id) => ({ clear: geo.get(id)?.clear ?? 0, void: geo.get(id)?.ceilingVoid ?? null }))) {
        const need = gap + h;
        const req: Requirement = R.custom('FIR-04', need, need, [...f04.sources, ...hSrc], `${s.id}: ${fmt(gap)} damper to slab (FIR-04) + ${fmt(h)} branch damper${s.branches?.branchHeight ? '' : ' (taken as the duct’s smaller side)'}`);
        const available = g.key.void ?? undefined;
        const ev = evaluate(available, [req]);
        const tier: Tier = available === undefined ? 'info' : ev.tier;
        add({ key: `toff:${s.id}:damper`, check: 'take-off zone', title: available === undefined ? `${s.id} branch damper needs ${fmt(need)} below the slab (enter the ceiling void depth to check)` : `${s.id} branch damper in the ${fmt(available)} ceiling void`, services: [s.id], levels: g.levels, achieved: available, ...ev, tier });
        zone({ serviceId: s.id, levels: g.levels, kind: 'damper', bottom: g.key.clear - gap - h, top: g.key.clear - gap, label: `FD ${fmt(h)}`, tier });
      }
    }

    // Access panels (DUC-23): at each damper, top and bottom; man-sized on large ducts, every N floors.
    if (e.form === 'duct' && R.isActive('DUC-23')) {
      const t = R.table(PANELS);
      const face = Math.min(e.body.w, e.body.d);
      const models = t.rows.map((_, i) => ({ model: R.text(PANELS, i, 'model'), frame: sizeOf(R.text(PANELS, i, 'frame')) })).filter((m) => m.frame.length);
      const fits = models.filter((m) => Math.min(...m.frame) <= face);
      const largest = fits[fits.length - 1]?.model ?? models[0]?.model ?? '';
      const big = R.param('DUC-23', 'large_duct_over');
      const every = R.param('DUC-23', 'every_floors');
      const large = !!big && (e.facts.ductW ?? 0) > big.value;
      const manSized = models[models.length - 1]?.model ?? largest;
      const ends = [...new Set([on[0]!, on[on.length - 1]!])];
      const extra = large && every ? on.filter((_, i) => i > 0 && i % every.value === 0 && !ends.includes(on[i]!)) : [];
      const damperAt = e.facts.damper ? at : [];
      const parts = [
        damperAt.length ? `${largest} next to the damper at ${list(damperAt, geo)}` : '',
        `${large ? manSized : largest} at the top and bottom (${list(ends, geo)})`,
        extra.length ? `${manSized} every ${fmt(every!.value)} floors (${list(extra, geo)})` : '',
      ].filter(Boolean);
      add({
        key: `panels:${s.id}`,
        check: 'access panels',
        title: `${s.id} access panels: ${parts.join('; ')}`,
        services: [s.id],
        levels: on,
        unit: '-',
        tier: 'info',
        ruleIds: ['DUC-23'],
        sources: [...(large && big ? [big.source] : []), ...(extra.length && every ? [every.source] : [])],
        why: [`DUC-23: ${R.get('DUC-23').rule.rule}.`, `Largest panel whose frame fits the ${fmt(face)} duct face (Duct data): ${largest}.${large && big ? ` The duct is over ${fmt(big.value)}, so man-sized (${manSized}) at the top and bottom.` : ''}`],
      });
      for (const lv of [...new Set([...damperAt, ...ends, ...extra])]) zone({ serviceId: s.id, levels: [lv], kind: 'access-panel', bottom: 0, top: 0, label: ends.includes(lv) && large ? manSized : largest, tier: 'info' });
    }

    // Kitchen extract access panels (DUC-24).
    if (e.facts.classes.includes('kitchen-extract') && R.isActive('DUC-24')) {
      const p0 = R.get('DUC-24').rule.recommended.parsed;
      const spacing = p0.kind === 'compound' ? p0.parts.find((x) => x.kind === 'number') : undefined;
      const run = on.reduce((a, id) => a + (geo.get(id)?.floorToFloor ?? 0), 0);
      const every = spacing?.kind === 'number' ? spacing.value * (spacing.qualifier === 'm' ? M_TO_MM : 1) : 0;
      const n = every ? Math.ceil(run / every) + 1 : 0;
      add({ key: `ke:${s.id}`, check: 'access panels', title: `${s.id} kitchen extract: access panels at most ${R.get('DUC-24').rule.recommended.text.toString().split('/')[0]!.trim()} apart${n ? ` (about ${n} over the ${fmt(run)} run)` : ''}, at least ${R.get('DUC-24').rule.recommended.text.toString().split('/')[1]?.trim() ?? ''}, on the side of the duct`, services: [s.id], levels: on, unit: '-', tier: 'info', ruleIds: ['DUC-24'], sources: spacing?.kind === 'number' ? [{ kind: 'rule', ruleId: 'DUC-24', field: 'recommended', value: spacing.value }] : [], why: [`DUC-24: ${R.get('DUC-24').rule.rule}.`] });
    }

    // Vertical duct supports (DUC-22): bearer at each floor, max centres.
    if (e.form === 'duct' && R.isActive('DUC-22')) {
      const req = R.requirement('DUC-22', `${s.id}: ${R.get('DUC-22').rule.rule}`);
      const tallest = Math.max(...on.map((id) => geo.get(id)?.floorToFloor ?? 0));
      const tall = on.filter((id) => (geo.get(id)?.floorToFloor ?? 0) > (req.rec ?? Infinity));
      const ev = evaluate(tallest, [req]);
      add({ key: `sup:${s.id}`, check: 'supports', title: tall.length ? `${s.id}: storeys over ${fmt(req.rec ?? 0)} at ${list(tall, geo)} - add an intermediate support` : `${s.id}: supported at each floor, storeys up to ${fmt(tallest)}`, services: [s.id], levels: on, achieved: tallest, ...ev, tier: tall.length ? 'info' : ev.tier });
    }

    // Valve sets at pipe branches (VAL-01 / VAL-02), drawn under the slab above.
    if (e.form === 'pipe' && s.branches?.valves && at.length) {
      const size = e.facts.dn ?? e.facts.od ?? 0;
      const id = size > dnLimit(ctx) ? 'VAL-02' : 'VAL-01';
      if (R.isActive(id)) {
        valveRules.add(id);
        const req = R.requirement(id);
        for (const g of groupBy(at, (lv) => geo.get(lv)?.clear ?? 0)) {
          add({ key: `valves:${s.id}`, check: 'valves', title: `${s.id} valve sets: keep ${fmt(req.rec ?? 0)} clear above them`, services: [s.id], levels: g.levels, recommended: req.rec ?? undefined, unit: 'mm', tier: 'info', ruleIds: [id], sources: req.sources, why: [`${id}: ${R.get(id).rule.rule}.`] });
          zone({ serviceId: s.id, levels: g.levels, kind: 'valves', bottom: g.key - (req.rec ?? 0), top: g.key, label: `valves +${fmt(req.rec ?? 0)}`, tier: 'info' });
        }
      }
    }

    // Refrigerant branch kits (REF-10), with a header taking more height.
    if (e.form === 'vrf' && s.branches?.kit && at.length && R.isActive('REF-10')) {
      const header = s.branches.kit === 'header' ? R.param('REF-10', 'header_zone') : null;
      const req = header ? R.custom('REF-10', header.value, header.value, [header.source], `${s.id}: vertical zone for a branch header (REF-10)`) : R.requirement('REF-10', `${s.id}: vertical zone for a branch joint (REF-10)`);
      for (const g of groupBy(at, (lv) => geo.get(lv)?.clear ?? 0)) {
        const ev = evaluate(g.key, [req]);
        add({ key: `toff:${s.id}:kit`, check: 'take-off zone', title: `${s.id} ${header ? 'header' : 'branch joint'} zone in the ${fmt(g.key)} storey`, services: [s.id], levels: g.levels, achieved: g.key, ...ev });
        zone({ serviceId: s.id, levels: g.levels, kind: 'branch-kit', bottom: g.key - (req.rec ?? 0), top: g.key, label: header ? 'header' : 'branch kit', tier: ev.tier });
      }
      if (R.isActive('REF-11')) add({ key: `ref11:${s.id}`, check: 'take-off zone', title: `${s.id}: bends at branches at least ${fmt(R.requirement('REF-11').rec ?? 0)} radius`, services: [s.id], levels: at, unit: 'mm', tier: 'info', ruleIds: ['REF-11'], sources: R.requirement('REF-11').sources, recommended: R.requirement('REF-11').rec ?? undefined, why: [`REF-11: ${R.get('REF-11').rule.rule}.`] });
    }

    // Busbar tap-offs and boards: operating heights (ELE-15), supports clear of joints (ELE-10).
    if ((e.form === 'busbar' && s.branches?.tapOff && at.length) || e.form === 'panel') {
      const rng = R.get('ELE-15').rule.recommended.parsed;
      const lvls = e.form === 'panel' ? on : at;
      if (R.isActive('ELE-15') && rng.kind === 'range' && rng.min !== undefined && rng.max !== undefined) {
        add({ key: `ele15:${s.id}`, check: 'take-off zone', title: `${s.id}: ${e.form === 'panel' ? 'board' : 'tap-off'} controls ${R.get('ELE-15').rule.recommended.text} above the floor, terminations ${R.get('ELE-15').rule.practical.text}`, services: [s.id], levels: lvls, unit: 'mm', tier: 'info', ruleIds: ['ELE-15'], sources: [{ kind: 'rule', ruleId: 'ELE-15', field: 'recommended', value: rng.min }, { kind: 'rule', ruleId: 'ELE-15', field: 'recommended', value: rng.max }], why: [`ELE-15: ${R.get('ELE-15').rule.rule}.`] });
        zone({ serviceId: s.id, levels: lvls, kind: 'tap-off', bottom: rng.min, top: rng.max, label: e.form === 'panel' ? 'controls' : 'tap-off', tier: 'info' });
      }
      if (R.isActive('ELE-14')) add({ key: `ele14:${s.id}`, check: 'take-off zone', title: `${s.id}: room for the cable bend radius above and below${e.form === 'panel' ? ' the board' : ' the tap-off units'}`, services: [s.id], levels: lvls, unit: '-', tier: 'info', ruleIds: ['ELE-14'], sources: [], why: [`ELE-14: ${R.get('ELE-14').rule.rule}.`] });
    }
    if (e.form === 'busbar') {
      if (R.isActive('ELE-10')) add({ key: `ele10:${s.id}`, check: 'supports', title: `${s.id}: busbar supports at least ${fmt(R.requirement('ELE-10').rec ?? 0)} from a joint, never at a joint block`, services: [s.id], levels: on, unit: 'mm', tier: 'info', recommended: R.requirement('ELE-10').rec ?? undefined, ruleIds: ['ELE-10'], sources: R.requirement('ELE-10').sources, why: [`ELE-10: ${R.get('ELE-10').rule.rule}.`] });
      if (R.isActive('ELE-09')) add({ key: `ele09:${s.id}`, check: 'take-off zone', title: `${s.id}: where the busbar runs horizontally out of the riser, ${fmt(R.requirement('ELE-09').rec ?? 0)} to the soffit (${fmt(R.requirement('ELE-09').prac ?? 0)} at least)`, services: [s.id], levels: on, unit: 'mm', tier: 'info', recommended: R.requirement('ELE-09').rec ?? undefined, practical: R.requirement('ELE-09').prac ?? undefined, ruleIds: ['ELE-09'], sources: R.requirement('ELE-09').sources, why: [`ELE-09: ${R.get('ELE-09').rule.rule}.`] });
    }

    // In-riser equipment (D76): it must fit under the soffit, with room above a valve and meter set (VAL-01 / VAL-02).
    if (e.facts.atLevel && s.height) {
      const base = s.mountHeight ?? 0;
      const topOf = base + s.height;
      const src: ValueSource[] = [{ kind: 'input', serviceId: s.id, field: 'height', value: s.height }, ...(s.mountHeight ? [{ kind: 'input' as const, serviceId: s.id, field: 'mountHeight', value: s.mountHeight }] : [])];
      const parent = placed.find((x) => x.id === e.facts.parent);
      const valves = e.form === 'equipment';
      const size = parent?.envelope.facts.dn ?? parent?.envelope.facts.od;
      const id = size !== undefined && size <= dnLimit(ctx) ? 'VAL-01' : 'VAL-02';
      const req: Requirement | null = valves && R.isActive(id) ? R.requirement(id, `${s.id}: clear above the valves${size === undefined ? ' (size of the main not known: larger valves assumed)' : ''} (${id})`) : null;
      if (req) valveRules.add(id);
      for (const g of groupBy(on, (lv) => geo.get(lv)?.clear ?? 0)) {
        const room = g.key - topOf;
        if (room < 0) {
          add({ key: `eq:${s.id}`, check: 'equipment', title: `${s.id} is ${fmt(-room)} too tall for the ${fmt(g.key)} storey (top at ${fmt(topOf)} above the floor)`, services: [s.id], levels: g.levels, achieved: room, tier: 'red', ruleIds: [], sources: src, why: [`${s.id}: ${fmt(base)} above the floor + ${fmt(s.height)} high = ${fmt(topOf)}; floor to soffit ${fmt(g.key)}.`] });
        } else if (req) {
          const ev = evaluate(room, [req]);
          add({ key: `eq:${s.id}`, check: 'equipment', title: `${s.id}: ${fmt(room)} clear above the valve and meter set`, services: [s.id], levels: g.levels, achieved: room, ...ev, sources: [...ev.sources, ...src], why: [...ev.why, `Top of the set ${fmt(topOf)} above the floor; floor to soffit ${fmt(g.key)}.`] });
        } else {
          add({ key: `eq:${s.id}`, check: 'equipment', title: `${s.id} fits under the soffit: ${fmt(room)} clear above it`, services: [s.id], levels: g.levels, achieved: room, unit: 'mm', tier: 'info', ruleIds: [], sources: src, why: [`Top ${fmt(topOf)} above the floor; floor to soffit ${fmt(g.key)}.`] });
        }
        if (req) zone({ serviceId: s.id, levels: g.levels, kind: 'valves', bottom: topOf, top: topOf + (req.rec ?? 0), label: `valves +${fmt(req.rec ?? 0)}`, tier: 'info' });
      }
    }
    if (e.form === 'equipment' && R.isActive('ACC-09')) {
      add({ key: `acc09:${s.id}`, check: 'equipment', title: `${s.id}: meters read and strainers cleaned often - keep clear, immediate access from the door`, services: [s.id], levels: on, unit: '-', tier: 'info', ruleIds: ['ACC-09'], sources: [], why: [`ACC-09: ${R.get('ACC-09').rule.rule}.`] });
    }

    // Pipe end zones for air vents and drains (PIP-09), top and bottom of each run.
    if (e.form === 'pipe' && e.facts.classes.includes('wet') && !e.facts.classes.includes('drainage') && R.isActive('PIP-09')) {
      const req = R.requirement('PIP-09', `${s.id}: ${R.get('PIP-09').rule.rule}`);
      const bottom = on[0]!;
      const top = on[on.length - 1]!;
      const ends = [...new Set([bottom, top])];
      const clear = Math.min(...ends.map((lv) => geo.get(lv)?.clear ?? 0));
      const ev = evaluate(clear, [req]);
      add({ key: `end:${s.id}`, check: 'end zone', title: `${s.id} end zones for air vents and drains at ${list(ends, geo)}`, services: [s.id], levels: ends, achieved: clear, ...ev });
      const h = req.rec ?? 0;
      zone({ serviceId: s.id, levels: [bottom], kind: 'end-zone', bottom: 0, top: h, label: `end zone ${fmt(h)}`, tier: ev.tier });
      const c = geo.get(top)?.clear ?? 0;
      zone({ serviceId: s.id, levels: [top], kind: 'end-zone', bottom: c - h, top: c, label: `end zone ${fmt(h)}`, tier: ev.tier });
    }
  }

  if (valveRules.size) {
    const lv = riserLevels;
    for (const id of ['VAL-03', 'VAL-04', 'VAL-05']) {
      if (!R.isActive(id)) continue;
      const r = R.get(id).rule;
      const req = R.requirement(id);
      add({ key: `val:${id}`, check: 'valves', title: `${r.rule}: ${r.recommended.text}`, services: [], levels: lv, unit: 'mm', tier: 'info', ruleIds: [id], sources: req.sources, recommended: req.rec ?? undefined, why: [`${id}: ${r.rule}.`] });
    }
  }
  return { zones, results };
}

/** VAL-01 covers valves "up to DN50": the DN in its wording. */
function dnLimit(ctx: EngineContext): number {
  const m = /DN\s*(\d+)/i.exec(ctx.rules.get('VAL-01').rule.rule);
  return m ? Number(m[1]) : Infinity;
}
