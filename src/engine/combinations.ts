/**
 * Combination checks (SPEC 6.4) from the rulebook's Combinations tab. Which
 * services each row is about comes from the service library's segregation
 * classes (rules/service-types.json); what the row means (not adjacent, needs
 * justification...) comes from its wording.
 *
 * Decision D8: CMB-17/18 are information only (horizontal runs); SEG-03 is
 * about services inside an air duct, CMB-11 about sharing a riser - both stand.
 */
import type { Combination } from '../rules/schema.ts';
import type { EngineContext } from './context.ts';
import type { Facing } from './geometry.ts';
import { acrossWalkway } from './geometry.ts';
import type { CheckResult, CombinationMap, Envelope, PlacedService } from './types.ts';

/** Anything with an envelope: placed or not yet placed. */
export type Svc = { id: string; envelope: Envelope };

const has = (s: Svc, classes: string[]) => classes.includes('*') || classes.some((c) => s.envelope.facts.classes.includes(c));

function pairMatches(map: CombinationMap, p: Svc, q: Svc): boolean {
  if (!('a' in map)) return false;
  const aOnly = (s: Svc) => !map.a.includes('*') && has(s, map.a);
  return (aOnly(p) && has(q, map.b)) || (aOnly(q) && has(p, map.b));
}

/** Rows whose wording says two services may not sit next to each other. */
export function notAdjacentRows(ctx: EngineContext): { row: Combination; map: CombinationMap }[] {
  return ctx.rules.book.combinations
    .filter((c) => c.kind === 'not-adjacent')
    .map((c) => ({ row: c, map: ctx.library.combinations[c.id] }))
    .filter((x): x is { row: Combination; map: CombinationMap } => !!x.map && !('infoOnly' in x.map));
}

/** Would placing these two next to each other break a "not adjacent" row? */
export function mustNotTouch(ctx: EngineContext, p: Svc, q: Svc): boolean {
  return notAdjacentRows(ctx).some(({ map }) => pairMatches(map, p, q));
}

/** Another service on the same wall sits wholly between these two, along that wall. */
function between(items: PlacedService[], p: PlacedService, q: PlacedService): boolean {
  if (p.wall !== q.wall) return false;
  const along = (s: PlacedService): [number, number] => (s.wall === 'back' ? [s.outer.x, s.outer.x + s.outer.w] : [s.outer.y, s.outer.y + s.outer.d]);
  const [a, b] = along(p)[0] <= along(q)[0] ? [along(p), along(q)] : [along(q), along(p)];
  return items.some((c) => c !== p && c !== q && c.wall === p.wall && along(c)[0] >= a[1] && along(c)[1] <= b[0]);
}

function rowRuleIds(c: Combination): string[] {
  return [c.id, ...c.related];
}

export function combinationResults(items: PlacedService[], facing: Facing[], levels: string[], ctx: EngineContext): CheckResult[] {
  const out: CheckResult[] = [];
  const permittedPairs = new Set<string>();
  const key = (p: PlacedService, q: PlacedService) => [p.id, q.id].sort().join('|');
  const pairs: [PlacedService, PlacedService][] = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) pairs.push([items[i]!, items[j]!]);

  for (const c of ctx.rules.book.combinations) {
    const map = ctx.library.combinations[c.id];
    if (c.kind === 'permitted' && map) for (const [p, q] of pairs) if (pairMatches(map, p, q)) permittedPairs.add(key(p, q));
  }

  for (const c of ctx.rules.book.combinations) {
    const map = ctx.library.combinations[c.id];
    if (!map || 'infoOnly' in map || c.kind === 'permitted') continue;
    const base = { check: 'combination' as const, levels, unit: '-', ruleIds: rowRuleIds(c), sources: [] };
    const rowText = `${c.id}: ${c.serviceA} / ${c.serviceB} - ${c.rule}${c.note ? ` (${c.note})` : ''}.`;

    if ('present' in map) {
      const found = items.filter((s) => has(s, map.present));
      if (found.length) out.push({ ...base, key: `cmb:${c.id}`, title: `${c.serviceA}: ${c.rule}`, services: found.map((s) => s.id), tier: 'info', why: [rowText] });
      continue;
    }

    const matched = pairs.filter(([p, q]) => pairMatches(map, p, q) && !(c.kind === 'needs-justification' && permittedPairs.has(key(p, q))));
    if (!matched.length) continue;
    const names = (ps: [PlacedService, PlacedService][]) => ps.map(([p, q]) => `${p.id} and ${q.id}`).join(', ');
    const svc = (ps: [PlacedService, PlacedService][]) => [...new Set(ps.flatMap(([p, q]) => [p.id, q.id]))];

    switch (c.kind) {
      case 'not-adjacent': {
        // Facing each other across a walk-in walkway is not "next to each other" (decision D61).
        // Another service between them along the same wall keeps them apart (SEG-06), even one standing off the wall (D101).
        const touching = matched.filter(([p, q]) => !between(items, p, q) && facing.some((f) => !f.clash && !acrossWalkway(f) && ((f.a === p && f.b === q) || (f.a === q && f.b === p))));
        const seg06 = ctx.rules.isActive('SEG-06') ? ['SEG-06'] : [];
        const space = seg06.length ? [`SEG-06: ${ctx.rules.get('SEG-06').rule.rule} - here by another service between them, or the walkway (decision D61).`] : [];
        out.push(
          touching.length
            ? { ...base, ruleIds: [...base.ruleIds, ...seg06], key: `cmb:${c.id}`, title: `Not adjacent: ${names(touching)} sit next to each other`, services: svc(touching), tier: 'red', note: 'Fixed: put another service between them or move one.', why: [rowText, `Next to each other: ${names(touching)}.`, ...space] }
            : { ...base, ruleIds: [...base.ruleIds, ...seg06], key: `cmb:${c.id}`, title: `Not adjacent: ${c.serviceA} kept apart from ${c.serviceB}`, services: svc(matched), tier: 'green', why: [rowText, `Kept apart: ${names(matched)}.`, ...space] },
        );
        break;
      }
      case 'needs-justification':
        out.push({ ...base, key: `cmb:${c.id}`, title: `Needs justification: ${names(matched)}`, services: svc(matched), tier: 'amber', note: `Only acceptable with a recorded justification. ${c.note}`.trim(), why: [rowText] });
        break;
      case 'prohibited':
        out.push({ ...base, key: `cmb:${c.id}`, title: `${c.serviceA} / ${c.serviceB}: ${c.rule}`, services: svc(matched), tier: 'info', why: [rowText, 'The tool never routes one service inside another, so this is shown as a reminder.'] });
        break;
      case 'min-separation':
        out.push({ ...base, key: `cmb:${c.id}`, title: `${c.serviceA} / ${c.serviceB}: kept apart${c.minSeparation.text !== '-' ? ` (${c.minSeparation.text})` : ''} - checked with the service gaps: ${names(matched)}`, services: svc(matched), tier: 'info', why: [rowText, 'The separation is part of the gap needed between these services (ELE-01, ELE-13, REF-12, REF-14), so it shows on each service gap.'] });
        break;
      default:
        out.push({ ...base, key: `cmb:${c.id}`, title: `${c.serviceA} / ${c.serviceB}: ${c.rule}`, services: svc(matched), tier: 'info', why: [rowText] });
    }
  }
  return out;
}
