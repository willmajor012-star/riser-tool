/**
 * Outline check, RIBA Stage 1-2 (SPEC 6.11, decision D71): a quick area check
 * from the floor area a riser serves and its air volumes, before (or alongside)
 * the services.
 *  - OUT-03: floor area served per floor, at most about the rule's value.
 *  - OUT-01: air duct space = (supply + extract airflow) / the rule's velocity.
 *  - OUT-02: piped and electrical space = the rule's m2 per its unit volume
 *    (the volume is read from the rule's unit, e.g. "m2 per 5000 m3") of the
 *    building volume the riser serves (floor area x floor-to-floor heights).
 *  - The total, against the riser's internal area: checked for an existing
 *    riser, shown for comparison when sizing.
 */
import type { Project, Riser } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import { levelGeometry } from './levels.ts';
import { evaluate } from './tiers.ts';
import type { CheckResult, Requirement, ValueSource } from './types.ts';

const MM_PER_M = 1000; // not-a-rule: unit conversion
const MM2_PER_M2 = 1e6; // not-a-rule: unit conversion
const DP = 2; // not-a-rule: display, decimal places for m2
const round = (x: number) => Number(x.toFixed(DP));

/** The volume in a unit such as "m2 per 5000 m3". */
function perVolume(unit: string): number | null {
  const m = /per\s+([\d,]+)\s*m3/i.exec(unit);
  return m ? Number(m[1]!.replace(/,/g, '')) : null;
}

export function outlineResults(project: Project, riser: Riser, levels: string[], size: { width: number; depth: number; existing: boolean } | null, ctx: EngineContext): CheckResult[] {
  const R = ctx.rules;
  const out: CheckResult[] = [];
  const area = riser.areaServed;
  const air = (riser.airSupply ?? 0) + (riser.airExtract ?? 0);
  if (!area && !air) return out;
  const base = { check: 'outline' as const, services: [], levels };

  // OUT-03: floor area per riser.
  if (area && R.isActive('OUT-03')) {
    const req: Requirement = { ...R.requirement('OUT-03', `Floor area served per riser, per floor (OUT-03: ${R.get('OUT-03').rule.rule})`), exact: true };
    const ev = evaluate(area, [req]);
    out.push({ ...base, key: 'out03', title: `Floor area served: ${area} m2 per floor`, achieved: area, ...ev, unit: 'm2' });
  }

  // OUT-01: air duct space.
  let airArea = 0;
  const sources: ValueSource[] = [];
  if (air && R.isActive('OUT-01')) {
    const r = R.requirement('OUT-01');
    if (r.rec !== null && r.rec > 0) {
      airArea = air / r.rec;
      sources.push(...r.sources);
      out.push({
        ...base,
        key: 'out01',
        title: `Outline air duct space: ${round(airArea)} m2 (${round(air)} m3/s at ${r.rec} m/s)`,
        achieved: round(airArea),
        unit: 'm2',
        tier: 'info',
        ruleIds: ['OUT-01'],
        sources: r.sources,
        why: [`OUT-01: ${R.get('OUT-01').rule.rule}.`, `Supply ${riser.airSupply ?? 0} + extract ${riser.airExtract ?? 0} m3/s, divided by ${r.rec} m/s.`],
      });
    } else out.push({ ...base, key: 'out01', title: 'Outline air duct space: OUT-01 needs a value', unit: '-', tier: 'needs-value', ruleIds: ['OUT-01'], sources: [], why: [] });
  }

  // OUT-02: piped and electrical space from the volume served.
  let pipeRec = 0;
  let pipePrac = 0;
  if (area && R.isActive('OUT-02')) {
    const r = R.requirement('OUT-02');
    const per = perVolume(R.get('OUT-02').rule.unit);
    const geo = levelGeometry(project);
    const height = levels.reduce((h, id) => h + (geo.get(id)?.floorToFloor ?? 0), 0) / MM_PER_M;
    const volume = area * height;
    if (r.rec !== null && per && height > 0) {
      pipeRec = (volume / per) * r.rec;
      pipePrac = (volume / per) * (r.prac ?? r.rec);
      sources.push(...r.sources);
      out.push({
        ...base,
        key: 'out02',
        title: `Outline piped and electrical space: ${round(pipePrac)} to ${round(pipeRec)} m2 (volume served ${Math.round(volume)} m3)`,
        achieved: round(pipeRec),
        unit: 'm2',
        tier: 'info',
        ruleIds: ['OUT-02'],
        sources: r.sources,
        why: [`OUT-02: ${R.get('OUT-02').rule.rule}.`, `Volume served = ${area} m2 x ${round(height)} m (floor-to-floor heights of the levels served) = ${Math.round(volume)} m3.`, `${r.prac ?? r.rec} to ${r.rec} ${R.get('OUT-02').rule.unit}.`],
      });
    } else out.push({ ...base, key: 'out02', title: `Outline piped and electrical space: ${per ? 'OUT-02 needs a value' : "OUT-02's unit doesn't give the volume (e.g. 'm2 per 5000 m3')"}`, unit: '-', tier: 'needs-value', ruleIds: ['OUT-02'], sources: [], why: [] });
  }

  // Total outline area, against the riser.
  const rec = airArea + pipeRec;
  const prac = airArea + pipePrac;
  if (rec > 0) {
    const actual = size ? (size.width * size.depth) / MM2_PER_M2 : undefined;
    const ids = [...(airArea ? ['OUT-01'] : []), ...(pipeRec ? ['OUT-02'] : [])];
    const reqs: Requirement[] = [{ ruleId: ids[0]!, rec: round(rec), prac: round(prac), needsValue: false, fixed: false, tighter: 'smaller', sources, text: 'Outline riser area (OUT-01 + OUT-02)', note: '', exact: true }];
    const ev = evaluate(actual, reqs);
    const checked = !!size?.existing && actual !== undefined;
    out.push({
      ...base,
      key: 'outline',
      title: `Outline riser area ${round(prac)} to ${round(rec)} m2${actual !== undefined ? `: this riser ${round(actual)} m2${checked ? '' : ' (sized from the services)'}` : ''}`,
      achieved: actual === undefined ? undefined : round(actual),
      recommended: round(rec),
      practical: round(prac),
      unit: 'm2',
      tier: checked ? ev.tier : 'info',
      ruleIds: ids,
      sources,
      why: [
        'Stage 1-2 allowance: air duct space (OUT-01) plus piped and electrical space (OUT-02), before access and clearances are worked out in detail.',
        checked ? "Checked against the existing riser's internal area." : 'For comparison only: the size above is worked out from the services and their clearances.',
      ],
    });
  }
  return out;
}
