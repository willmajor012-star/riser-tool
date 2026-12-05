/**
 * Spare capacity (SPEC 6.10): the largest additional service of each common
 * kind that would still fit beside the services already in the riser, for the
 * whole height and for each floor configuration that differs.
 *
 * The kinds and the sizes to try come from the service library ("spare" in
 * rules/service-types.json), largest first. Each size is tried at the first
 * place along the riser's walls (the arrangement's walls) where it keeps the
 * gaps the rulebook asks for - to the services already there, to the walls and
 * to the door line - at recommended values, else at practical values.
 */
import type { Service, ServiceWall } from '../project/schema.ts';
import type { ClearanceOptions } from './clearances.ts';
import type { EngineContext } from './context.ts';
import { envelopeOf } from './envelope.ts';
import type { Level } from './layout.ts';
import { fitLayout } from './layout.ts';
import { half } from './num.ts';
import type { CheckResult, LevelPlan, PlacedService, Rect, SpareProbe, SpareResult } from './types.ts';

/** IDs given to the trial services (never shown as services). */
const PROBE_ID = 'SPARE-';

export function sizeLabel(size: Partial<Service>): string {
  if (size.width && size.depth) return `${size.width} x ${size.depth}`;
  if (size.diameter) return `Ø${size.diameter}`;
  if (size.dn) return `DN${size.dn}`;
  if (size.width) return `${size.width} wide`;
  return '';
}

function wallsText(walls: ServiceWall[]): string {
  return walls.includes('back') ? 'back wall' : 'side walls';
}

export interface SpareInput {
  placed: PlacedService[];
  configs: LevelPlan[];
  riserLevels: string[];
  width: number;
  depth: number;
  walls: ServiceWall[];
  ctx: EngineContext;
  opts: ClearanceOptions;
}

/** Where the probe would go at this size, or null if it doesn't fit. */
function tryProbe(probe: SpareProbe, size: Partial<Service>, obstacles: PlacedService[], levels: string[], level: Level, avoid: boolean, inp: SpareInput): Rect[] | null {
  const services: Service[] = Array.from({ length: probe.count }, (_, i) => ({ ...size, id: `${PROBE_ID}${i + 1}`, type: probe.type }));
  const envs = services.map((s) => envelopeOf(s, inp.ctx));
  if (envs.some((e) => e.errors.length || !(e.outer.w > 0 && e.outer.d > 0))) return null;
  const positions = new Map(obstacles.map((p) => [p.id, { x: p.cx, y: p.cy, wall: p.wall }]));
  const levelsOf = new Map<string, string[]>([...obstacles.map((p): [string, string[]] => [p.id, p.levels]), ...envs.map((e): [string, string[]] => [e.serviceId, levels])]);
  const laid = fitLayout([...obstacles.map((p) => p.envelope), ...envs], positions, levelsOf, inp.ctx, inp.opts, {
    width: inp.width,
    depth: inp.depth,
    open: false,
    walls: inp.walls,
    attempts: [[level, avoid]],
    checkFront: true,
  });
  if (envs.some((e) => laid.unplaced.includes(e.serviceId))) return null;
  return laid.placed.filter((p) => p.id.startsWith(PROBE_ID)).map((p) => p.outer);
}

/** Largest size that fits (sizes are largest first; a smaller size fits wherever a larger one does). */
function largest(probe: SpareProbe, obstacles: PlacedService[], levels: string[], inp: SpareInput): { index: number; level: Level; rects: Rect[]; incompatible: boolean } | null {
  // Recommended gaps, then practical; last, recommended gaps but next to a service it should not be next to.
  const passes: [Level, boolean][] = [
    ['rec', true],
    ['prac', true],
    ['rec', false],
  ];
  for (const [level, avoid] of passes) {
    const n = probe.sizes.length;
    const at = (i: number) => tryProbe(probe, probe.sizes[i]!, obstacles, levels, level, avoid, inp);
    let found = n ? at(n - 1) : null;
    if (!found) continue;
    let lo = 0;
    let hi = n - 1;
    let rects = found;
    while (lo < hi) {
      const mid = Math.floor(half(lo + hi));
      const r = at(mid);
      if (r) {
        hi = mid;
        rects = r;
      } else lo = mid + 1;
    }
    found = rects;
    return { index: hi, level, rects: found, incompatible: !avoid };
  }
  return null;
}

export function spareCapacity(inp: SpareInput): { spare: SpareResult[]; results: CheckResult[] } {
  const probes = inp.ctx.library.spare?.probes ?? [];
  const spare: SpareResult[] = [];
  const results: CheckResult[] = [];
  if (!inp.placed.length) return { spare, results };
  const scopes = [{ items: inp.placed, levels: inp.riserLevels, whole: true }];
  if (inp.configs.length > 1) for (const c of inp.configs) scopes.push({ items: inp.placed.filter((p) => c.serviceIds.includes(p.id)), levels: c.levels, whole: false });

  for (const probe of probes) {
    if (!inp.ctx.types.has(probe.type) || !probe.sizes.length) continue;
    let wholeIndex = -1;
    for (const scope of scopes) {
      const best = largest(probe, scope.items, scope.levels, inp);
      const index = best?.index ?? probe.sizes.length;
      if (scope.whole) wholeIndex = index;
      // Show a floor configuration only where more fits than over the whole height.
      else if (index >= wholeIndex) continue;
      const size = best ? sizeLabel(probe.sizes[best.index]!) : null;
      spare.push({ probe: probe.id, label: probe.label, levels: scope.levels, whole: scope.whole, size, level: best?.level ?? null, incompatible: best?.incompatible ?? false, rects: best?.rects ?? [] });
      const more = probe.count === 1 ? 'one more' : `${probe.count} more`;
      const where = scope.whole ? (inp.configs.length > 1 ? ', full height' : '') : ', these floors';
      const first = sizeLabel(probe.sizes[0]!);
      const last = sizeLabel(probe.sizes[probe.sizes.length - 1]!);
      results.push({
        key: `spare:${probe.id}${scope.whole ? '' : `:${scope.levels.join('|')}`}`,
        check: 'spare capacity',
        title: best ? `Spare capacity${where}: ${more} ${probe.label} ${size}${best.incompatible ? ', but only next to a service it should be kept apart from (see "not adjacent")' : best.level === 'prac' ? ' (only with practical gaps)' : ''}` : `Spare capacity${where}: no room for ${probe.count === 1 ? 'another' : `${probe.count} more`} ${probe.label} (smallest tried ${last})`,
        services: [],
        levels: scope.levels,
        unit: '-',
        tier: 'info',
        ruleIds: ['GEN-02'],
        sources: [],
        why: [
          `Tried ${probe.label} from ${first} down to ${last} (service library, spare capacity), ${probe.count === 1 ? 'one' : `${probe.count} together`}, at the first place along the ${wallsText(inp.walls)} that keeps the gaps to the services already there, the walls and the door line - recommended gaps first, then practical.`,
          best ? `Largest that fits: ${size}${best.incompatible ? ', and only next to a service from a "not adjacent" combination row' : best.level === 'prac' ? ', and only with practical gaps' : ''}.` : 'None of the sizes tried fits.',
          'Future allowance (GEN-02) is separate: it is the space kept free for growth.',
        ],
      });
    }
  }
  return { spare, results };
}
