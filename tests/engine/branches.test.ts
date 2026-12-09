/** Branch take-offs with a size, teed off high or low (D99-D101). */
import { describe, expect, it } from 'vitest';
import { neededGap, wallRequirements } from '../../src/engine/clearances.ts';
import { runProject } from '../../src/engine/index.ts';
import { legId, positionHolder, withPosition } from '../../src/engine/legs.ts';
import { sectionSheets } from '../../src/export/drawing/sheet.ts';
import type { Branches, Project } from '../../src/project/schema.ts';
import { builtIn, ctx, library, loadProject } from './helpers.ts';

const b2 = () => loadProject('tests/benchmarks/B2.riser.json');
const run = (p: Project) => runProject(p, builtIn, library).risers[0]!;
const lthw = (p: Project, branches: Branches) => {
  for (const s of p.risers[0]!.services) if (s.type === 'lthw') s.branches = branches;
};
const low: Branches = { at: 'every', route: 'low', dn: 40, valves: true, meter: true, setLength: 900 };

describe('a branch teed off at low level (D99)', () => {
  it('stands beside its main as a leg of its own, after the flow and return pair', () => {
    const p = b2();
    const before = run(p);
    lthw(p, low);
    const res = run(p);
    const order = res.order;
    expect(order.indexOf('LTHW-F-BR')).toBe(order.indexOf('LTHW-R') + 1);
    expect(order.indexOf('LTHW-R-BR')).toBe(order.indexOf('LTHW-R') + 2);
    const leg = res.services.find((s) => s.id === 'LTHW-F-BR')!;
    // Sized from the branch DN, insulated like its main, on every level the main is on.
    expect(leg.envelope.facts.dn).toBe(40);
    expect(leg.envelope.facts.atLevel).toBe(true);
    expect(leg.levels).toEqual(res.services.find((s) => s.id === 'LTHW-F')!.levels);
    // It takes room, so the riser grows; it isn't in the slab openings.
    expect(res.width).toBeGreaterThan(before.width);
    expect(res.services.find((s) => s.id === 'LTHW-F')!.levels.length).toBeGreaterThan(0);
    expect(res.results.filter((x) => x.tier === 'red')).toEqual([]);
  });

  it('carries the valve and meter set: tool access beside the leg, not the main', () => {
    const p = b2();
    lthw(p, low);
    const res = run(p);
    const opts = { ductCheck: p.risers[0]!.ductCheck, walkIn: true, fireStopped: false };
    const main = res.services.find((s) => s.id === 'LTHW-F')!.envelope;
    const leg = res.services.find((s) => s.id === 'LTHW-F-BR')!.envelope;
    const ids = (e: typeof main) => wallRequirements(e, 'left', ctx, opts).flatMap((r) => r.sources.map((s) => ('ruleId' in s ? s.ruleId : '')));
    expect(ids(leg)).toContain('GEN-01');
    expect(ids(main)).not.toContain('GEN-01');
    expect(neededGap(wallRequirements(leg, 'left', ctx, opts), 'rec')).toBeGreaterThanOrEqual(neededGap(wallRequirements(main, 'left', ctx, opts), 'rec'));
  });

  it('a set width wider than the pipe widens the leg', () => {
    const p = b2();
    lthw(p, { ...low, setWidth: 300 });
    const leg = run(p).services.find((s) => s.id === 'LTHW-F-BR')!;
    expect(leg.outer.w).toBe(300);
  });

  it('checks the set fits in the vertical below the high-level exit, with room above it', () => {
    const p = b2();
    lthw(p, low);
    const ok = run(p).results.find((x) => x.key === 'leg:LTHW-F')!;
    expect(ok.tier).toBe('green');
    expect(ok.ruleIds).toContain('VAL-01');
    lthw(p, { ...low, setLength: 4000 });
    const red = run(p).results.find((x) => x.key.startsWith('leg:LTHW-F'))!;
    expect(red.tier).toBe('red');
    expect(red.title).toMatch(/too long/);
  });

  it('asks for the branch size rather than guessing it', () => {
    const p = b2();
    lthw(p, { ...low, dn: undefined });
    const env = run(p).results.find((x) => x.key === 'env:LTHW-F-BR')!;
    expect(env.tier).toBe('red');
    expect(env.title).toMatch(/branch size of LTHW-F/);
  });

  it('only on the levels ticked', () => {
    const p = b2();
    lthw(p, { ...low, at: 'listed', levels: ['L03', 'L04'] });
    const leg = run(p).services.find((s) => s.id === 'LTHW-F-BR')!;
    expect(leg.levels).toEqual(['L03', 'L04']);
  });

  it('keeps a dragged leg where it was put, in its main’s branch settings', () => {
    const p = b2();
    lthw(p, low);
    const r = p.risers[0]!;
    const res = run(p);
    const leg = res.services.find((s) => s.id === legId('LTHW-F'))!;
    const tmp = withPosition(r, leg.id, { x: leg.cx + 50, y: leg.cy });
    expect(runProject({ ...p, risers: [tmp] }, builtIn, library).risers[0]!.services.find((s) => s.id === leg.id)!.cx).toBe(leg.cx + 50);
    positionHolder(r, leg.id)!.position = { x: leg.cx + 50, y: leg.cy };
    expect(r.services.find((s) => s.id === 'LTHW-F')!.branches!.position).toEqual({ x: leg.cx + 50, y: leg.cy });
    expect(run(p).services.find((s) => s.id === leg.id)!.cx).toBe(leg.cx + 50);
  });

  it('is drawn in the section: the leg with its set, the tee and the high-level exit', () => {
    const p = b2();
    lthw(p, low);
    const res = run(p);
    const d = res.branches.find((x) => x.main === 'LTHW-F')!;
    expect(d.route).toBe('low');
    expect(d.leg).toBe('LTHW-F-BR');
    expect(d.size).toBe('DN40');
    expect(d.set!.top - d.set!.bottom).toBeCloseTo(900);
    const sheets = sectionSheets({ project: p, riser: p.risers[0]!, res, library });
    const legs = sheets.flatMap((s) => s.drawing.markups.filter((m) => m.subject === 'Branch leg (teed off low)'));
    expect(legs.length).toBeGreaterThan(0);
    // Valves and meter symbols: closed polygons and a circle with M.
    expect(legs[0]!.items.some((i) => i.shape.type === 'circle')).toBe(true);
    // The leg column itself isn't drawn as a floor-to-soffit box of equipment.
    expect(sheets.flatMap((s) => s.drawing.markups).some((m) => m.key.endsWith('/LTHW-F-BR@L00'))).toBe(false);
  });
});

describe('a branch teed off at high level with a size (D100)', () => {
  it('takes the branch pipe and the room above its valves under the slab', () => {
    const p = b2();
    lthw(p, { at: 'every', dn: 50, valves: true, meter: true });
    const res = run(p);
    const zone = res.zones.find((z) => z.serviceId === 'LTHW-F' && z.kind === 'valves')!;
    const d = res.branches.find((x) => x.main === 'LTHW-F')!;
    expect(d.route).toBe('high');
    expect(d.outer).toBeGreaterThan(0);
    // VAL-01 (DN50 and under): 150 clear above the valves, plus the branch pipe itself.
    expect(zone.top - zone.bottom).toBeCloseTo(150 + d.outer);
    expect(res.services.some((s) => s.id === 'LTHW-F-BR')).toBe(false);
    // The set is on the main's branch: tool access beside the main (D82).
    const main = res.services.find((s) => s.id === 'LTHW-F')!.envelope;
    expect(wallRequirements(main, 'left', ctx, { ductCheck: 'simple', walkIn: true, fireStopped: false }).some((r) => r.sources.some((s) => 'ruleId' in s && s.ruleId === 'GEN-01'))).toBe(true);
  });
});
