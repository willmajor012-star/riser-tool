/**
 * Refrigerant trays, electrical reminders and ventilation (SPEC 6.3, 6.8).
 *
 * VRF tray width (REF-06 to REF-09), pipe sets per system (REF-04, REF-05),
 * insulation (REF-01, REF-02), flammable refrigerants (REF-13).
 * Ventilation need and free area (VEN-01, VEN-02 / BS 8313 Table 1), closing
 * devices (VEN-03) and gas (VEN-04).
 */
import type { Riser } from '../project/schema.ts';
import type { EngineContext } from './context.ts';
import { fmt } from './envelope-base.ts';
import { vrfTrayNeed } from './envelope-mep.ts';
import { evaluate } from './tiers.ts';
import type { CheckResult, Envelope, ValueSource } from './types.ts';

const MM2_PER_M2 = 1_000_000; // not-a-rule: unit conversion

function area(n: number): string {
  return n < 1 ? n.toFixed(3) : n.toFixed(2); // not-a-rule: decimal places shown
}

export function refrigerantResults(envs: Envelope[], levelsOf: Map<string, string[]>, ctx: EngineContext): CheckResult[] {
  const R = ctx.rules;
  const out: CheckResult[] = [];
  for (const e of envs.filter((x) => x.form === 'vrf' && x.facts.vrf && x.facts.vrf.pipes.length)) {
    const v = e.facts.vrf!;
    const s = e.facts.service;
    const levels = levelsOf.get(e.serviceId) ?? [];
    const g = R.requirement('REF-07');
    const ed = R.requirement('REF-08');
    const dias = v.pipes.map((p) => p.insulated);
    const rec = Math.ceil(vrfTrayNeed(dias, g.rec ?? 0, ed.rec ?? 0));
    const prac = Math.ceil(vrfTrayNeed(dias, g.prac ?? g.rec ?? 0, ed.prac ?? ed.rec ?? 0));
    const sources: ValueSource[] = [...g.sources, ...ed.sources];
    const width = e.outer.w;
    if (R.isActive('REF-06')) {
      const req = R.custom('REF-06', rec, prac, sources, `${e.serviceId}: one layer of ${v.pipes.length} insulated pipes + gaps between them (REF-07) + edge margins (REF-08) (REF-06)`);
      const ev = evaluate(width, [req]);
      const stacked = v.layers > 1;
      out.push({
        key: `tray:${e.serviceId}`,
        check: 'refrigerant tray',
        title: stacked ? `${e.serviceId} tray ${fmt(width)} wide: too narrow for one layer (${fmt(prac)} at practical gaps), pipes stacked in two layers` : `${e.serviceId} tray ${fmt(width)} wide${s.trayWidth ? '' : ' (sized by the tool)'}: one layer needs ${fmt(rec)}`,
        services: [e.serviceId],
        levels,
        achieved: width,
        ...ev,
        tier: stacked ? (R.isActive('REF-09') ? 'amber' : 'red') : ev.tier,
        ruleIds: [...ev.ruleIds, ...(stacked ? ['REF-09'] : [])],
        note: stacked ? `${R.get('REF-09').rule.rule} (REF-09): two layers is a squeeze. ${R.get('REF-09').rule.note}`.trim() : ev.note,
        unit: 'mm',
      });
    }
    const systems = s.systems ?? [];
    if (R.isActive('REF-04')) {
      out.push({ key: `ref04:${e.serviceId}`, check: 'refrigerant tray', title: `${e.serviceId} pipe sets: ${systems.map((x) => `${x.name || 'system'} ${x.kind === 'heat-recovery' ? 'heat recovery, 3 pipes' : 'heat pump, 2 pipes'}`).join('; ')}`, services: [e.serviceId], levels, unit: '-', tier: 'info', ruleIds: ['REF-04', ...(R.isActive('REF-05') ? ['REF-05'] : [])], sources: [], why: [`REF-04: ${R.get('REF-04').rule.rule}.`, ...(R.isActive('REF-05') ? [`REF-05: ${R.get('REF-05').rule.rule}.`] : [])] });
    }
    const ins = ['REF-01', 'REF-02'].filter((id) => R.isActive(id));
    if (ins.length) out.push({ key: `refins:${e.serviceId}`, check: 'refrigerant tray', title: `${e.serviceId}: every pipe insulated separately, closed-cell, rated to ${R.get('REF-02').rule.recommended.text}`, services: [e.serviceId], levels, unit: '-', tier: 'info', ruleIds: ins, sources: [], why: ins.map((id) => `${id}: ${R.get(id).rule.rule}.`) });
    if (v.flammable.length && R.isActive('REF-13')) {
      out.push({ key: `ref13:${e.serviceId}`, check: 'refrigerant tray', title: `Flammable refrigerant ${v.flammable.join(', ')}: shaft ventilated to open air, other pipes and cables protected (BS EN 378-3)`, services: [e.serviceId], levels, unit: '-', tier: 'info', ruleIds: ['REF-13'], sources: [], why: [`REF-13: ${R.get('REF-13').rule.rule}.`] });
    }
  }
  return out;
}

export function ventilationResults(riser: Riser, envs: Envelope[], width: number, depth: number, levels: string[], ctx: EngineContext): CheckResult[] {
  const R = ctx.rules;
  const out: CheckResult[] = [];
  if (!envs.length || !width || !depth) return out;
  const a = (width * depth) / MM2_PER_M2;
  const exemptUnder = R.param('VEN-01', 'exempt_area_under');
  const allExempt = envs.every((e) => e.facts.classes.includes('vent-exempt') && !e.facts.classes.includes('refrigerant-a2l'));
  if (R.isActive('VEN-01') && exemptUnder) {
    const exempt = allExempt && a < exemptUnder.value;
    out.push({
      key: 'ven01',
      check: 'ventilation',
      title: exempt ? `Riser ${area(a)} m2 with only exempt contents: ventilation not required (VEN-01)` : `Ventilate the riser (${area(a)} m2${allExempt ? '' : '; contents not all on the exempt list'})`,
      services: [],
      levels,
      unit: '-',
      tier: 'info',
      ruleIds: ['VEN-01'],
      sources: [exemptUnder.source],
      why: [`VEN-01: ${R.get('VEN-01').rule.rule}.`],
    });
    if (!exempt && R.isActive('VEN-02')) {
      const small = R.param('VEN-02', 'small_duct_max');
      const mid = R.param('VEN-02', 'mid_free_area');
      const over = R.param('VEN-02', 'large_duct_over');
      const div = R.param('VEN-02', 'large_divisor');
      if (small && mid && over && div) {
        const [free, src, how] = a <= small.value ? [a, small.source, 'the duct area'] : a <= over.value ? [mid.value, mid.source, `${area(mid.value)} m2 (duct ${area(small.value)} to ${area(over.value)} m2)`] : [a / div.value, div.source, `1/${fmt(div.value)} of the duct area`];
        const special = envs.filter((e) => e.facts.classes.some((c) => ['flammable-gas', 'flammable', 'oxidising-gas', 'toxic', 'refrigerant-a2l'].includes(c))).map((e) => e.serviceId);
        out.push({ key: 'ven02', check: 'ventilation', title: `Ventilation openings at the top and bottom, each at least ${area(free)} m2 free area${special.length ? ` (required: ${special.join(', ')})` : ''}`, services: special, levels, unit: 'm2', tier: 'info', ruleIds: ['VEN-02'], sources: [src], why: [`VEN-02: ${R.get('VEN-02').rule.rule}.`, `Riser ${fmt(width)} x ${fmt(depth)} = ${area(a)} m2, so each opening = ${how}.`] });
      }
    }
  }
  if (riser.fireStrategy === 'protected-shaft' && R.isActive('VEN-03')) out.push({ key: 'ven03', check: 'ventilation', title: 'Ventilation openings through the fire-resisting shaft need automatic closing devices', services: [], levels, unit: '-', tier: 'info', ruleIds: ['VEN-03'], sources: [], why: [`VEN-03: ${R.get('VEN-03').rule.rule}.`] });
  const gas = envs.filter((e) => e.facts.classes.includes('flammable-gas')).map((e) => e.serviceId);
  if (gas.length && R.isActive('VEN-04')) out.push({ key: 'ven04', check: 'ventilation', title: `Gas ${gas.join(', ')}: riser ventilated to a safe place (preferably outside), or a ventilated pipe-in-pipe sleeve (IGEM/UP/2)`, services: gas, levels, unit: '-', tier: 'info', ruleIds: ['VEN-04'], sources: [], why: [`VEN-04: ${R.get('VEN-04').rule.rule}.`] });
  return out;
}
