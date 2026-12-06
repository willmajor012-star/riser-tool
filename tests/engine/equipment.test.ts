/**
 * In-riser equipment (decision D76): branch valve and meter sets, control
 * panels and distribution boards take plan space on their own levels only,
 * don't pass through the slab, and are checked for height in the section.
 * Expected values come from the rulebook, not typed in.
 */
import { describe, expect, it } from 'vitest';
import { runRiser } from '../../src/engine/riser.ts';
import type { Riser, Service } from '../../src/project/schema.ts';
import { ctx, project, riser } from './helpers.ts';

const R = ctx.rules;
const run = (services: Service[], extra: Partial<Riser> = {}, levels = 3) => {
  const r = riser(services, extra);
  const p = project(r, levels);
  p.levels = p.levels.map((l, i) => ({ ...l, ffl: i * 4000, floorToFloor: 4000, slabDepth: 300 }));
  return runRiser(p, r, ctx);
};

const main: Service = { id: 'CW', type: 'dcws', od: 35 };
const lthw: Service = { id: 'LT', type: 'lthw', dn: 80 };
const set = (extra: Partial<Service> = {}): Service => ({ id: 'VMS', type: 'valve-meter-set', width: 400, depth: 250, height: 900, mountHeight: 300, parent: 'CW', ...extra });

describe('in-riser equipment', () => {
  it('takes plan space only on the levels it is on', () => {
    const r = run([main, set({ onLevels: ['L1'] })]);
    const placed = r.services.find((p) => p.id === 'VMS')!;
    expect(placed.levels).toEqual(['L1']);
    // Two floor configurations: with and without the set.
    expect(r.configurations.map((c) => c.serviceIds.includes('VMS'))).toEqual(expect.arrayContaining([true, false]));
  });

  it('goes at the end of the row, after the mains, so the slab opening stays round the mains (D78)', () => {
    const without = run([main, { id: 'SA', type: 'supply', width: 600, depth: 400 }], { fireStrategy: 'fire-stopped' });
    const r = run([main, set(), { id: 'SA', type: 'supply', width: 600, depth: 400 }], { fireStrategy: 'fire-stopped' });
    expect(r.order).toEqual(['CW', 'SA', 'VMS']);
    expect(r.openings.map((o) => o.width)).toEqual(without.openings.map((o) => o.width));
    const gap = r.results.find((x) => x.key === 'gap:SA:VMS' || x.key === 'gap:VMS:SA')!;
    expect(gap.ruleIds).toContain('GEN-01');
    expect(gap.achieved!).toBeGreaterThanOrEqual(R.requirement('GEN-01').rec!);
  });

  it('orders equipment by the mains it serves', () => {
    const r = run([main, lthw, set({ id: 'V2', parent: 'LT' }), set({ id: 'V1', parent: 'CW' })]);
    expect(r.order.slice(-2)).toEqual(['V1', 'V2']);
  });

  it('does not go through the slab: the opening and the seal gaps leave it out', () => {
    const r = run([main, set()], { fireStrategy: 'fire-stopped' });
    for (const o of r.openings) expect(o.services).not.toContain('VMS');
    const gap = r.results.find((x) => x.key === 'gap:CW:VMS' || x.key === 'gap:VMS:CW')!;
    expect(gap.ruleIds).not.toContain('FIR-09');
    const wall = r.results.filter((x) => x.key.startsWith('wall:VMS:'));
    expect(wall.length).toBeGreaterThan(0);
    for (const w of wall) expect(w.ruleIds).not.toContain('FIR-08');
  });

  it('takes the classes of the main it serves (a set on LTHW is a hot pipe)', () => {
    const r = run([lthw, set({ parent: 'LT' })]);
    const p = r.services.find((x) => x.id === 'VMS')!;
    expect(p.envelope.facts.classes).toContain('hot-pipe');
    expect(p.envelope.facts.parent).toBe('LT');
  });

  it('checks the room above a valve set against VAL-01 or VAL-02 by the size of the main, and draws the zone', () => {
    const small = run([main, set()]);
    const big = run([lthw, set({ parent: 'LT' })]);
    const clear = 4000 - 300; // not-a-rule: floor to floor less the slab in this test
    const room = clear - 300 - 900;
    const a = small.results.find((x) => x.key === 'eq:VMS')!;
    const b = big.results.find((x) => x.key === 'eq:VMS')!;
    expect(a.ruleIds).toContain('VAL-01');
    expect(b.ruleIds).toContain('VAL-02');
    expect(a.achieved).toBe(room);
    expect(a.tier).toBe('green');
    const z = big.zones.find((x) => x.serviceId === 'VMS' && x.kind === 'valves')!;
    expect(z.bottom).toBe(1200);
    expect(z.top).toBe(1200 + R.requirement('VAL-02').rec!);
  });

  it('flags an item too tall for the storey', () => {
    const r = run([main, set({ height: 3600 })]);
    const x = r.results.find((y) => y.key === 'eq:VMS')!;
    expect(x.tier).toBe('red');
  });

  it('treats a distribution board as on each floor, not through the slab, and shows CMB-05 next to a wet set', () => {
    const r = run([main, set(), { id: 'DB', type: 'distribution-board', width: 600, depth: 200, height: 1200 }], { fireStrategy: 'fire-stopped' });
    for (const o of r.openings) expect(o.services).not.toContain('DB');
    const db = r.services.find((p) => p.id === 'DB')!;
    expect(db.envelope.facts.atLevel).toBe(true);
    // Wet set beside the board: the Combinations tab's advice (CMB-05) is shown.
    const c = r.results.filter((x) => x.check === 'combination' && x.services.includes('VMS') && x.services.includes('DB'));
    expect(c.map((x) => x.key).join(' ')).toContain('CMB-05');
  });

  it('asks for the width and depth of an item', () => {
    const r = run([main, { id: 'X', type: 'valve-meter-set' }]);
    const env = r.results.find((x) => x.key === 'env:X')!;
    expect(env.tier).toBe('red');
    expect(env.title).toContain('item width');
  });
});

describe('branch valves on a pipe (D82)', () => {
  const pipes = (valves: boolean): Service[] => [
    { id: 'LF', type: 'lthw', dn: 50, branches: { at: 'every', valves: valves || undefined } },
    { id: 'LR', type: 'lthw', dn: 50, branches: { at: 'every', valves: valves || undefined } },
  ];

  it('widens the riser: tool access (GEN-01) each side of a pipe with a valve set', () => {
    const without = run(pipes(false));
    const withV = run(pipes(true));
    expect(withV.sizeRecommended!.width).toBeGreaterThan(without.sizeRecommended!.width);
    const gap = withV.results.find((x) => x.key === 'gap:LF:LR' || x.key === 'gap:LR:LF')!;
    expect(gap.ruleIds).toContain('GEN-01');
    expect(gap.achieved!).toBeGreaterThanOrEqual(R.requirement('GEN-01').rec!);
  });

  it('takes no extra plan space for a branch without valves', () => {
    const none = run(pipes(false).map((s) => ({ ...s, branches: undefined })));
    const plain = run(pipes(false));
    expect(plain.sizeRecommended!.width).toBe(none.sizeRecommended!.width);
  });
});
