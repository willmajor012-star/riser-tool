/**
 * Phase 4 engine (SPEC 6.3, 6.10): services on the side walls, locked
 * positions, grouped order, spare capacity and the options offered when the
 * services don't fit. Expected numbers are read from the rulebook.
 */
import { describe, expect, it } from 'vitest';
import { localFace, partOffset, place, walkInSpace } from '../../src/engine/geometry.ts';
import { envelopeOf } from '../../src/engine/envelope.ts';
import { runRiser } from '../../src/engine/riser.ts';
import type { Riser, Service } from '../../src/project/schema.ts';
import { ctx, loadProject, project, riser } from './helpers.ts';

const R = ctx.rules;
const rec = (id: string) => R.requirement(id).rec!;

const run = (services: Service[], extra: Partial<Riser> = {}, opts = {}) => {
  const r = riser(services, extra);
  return runRiser(project(r), r, ctx, opts);
};
const result = (r: ReturnType<typeof run>, key: string) => r.results.find((x) => x.key === key);

const duct = (id: string, width = 600, depth = 400): Service => ({ id, type: 'supply', width, depth });
const pipe = (id: string, type = 'lthw', dn = 50): Service => ({ id, type, dn });

describe('orientation', () => {
  it('turns a side-wall service: its width runs along the wall (plan y)', () => {
    const e = envelopeOf(duct('D', 1000, 500), ctx);
    const back = place(e, 0, 0, [], 'back');
    const left = place(e, 0, 0, [], 'left');
    expect([back.outer.w, back.outer.d]).toEqual([e.outer.w, e.outer.d]);
    expect([left.outer.w, left.outer.d]).toEqual([e.outer.d, e.outer.w]);
  });

  it("maps plan faces to the service's own faces", () => {
    expect(localFace({ wall: 'back' }, 'front')).toBe('front');
    expect(localFace({ wall: 'left' }, 'left')).toBe('back');
    expect(localFace({ wall: 'left' }, 'right')).toBe('front');
    expect(localFace({ wall: 'right' }, 'right')).toBe('back');
    expect(localFace({ wall: 'right' }, 'left')).toBe('front');
  });

  it('turns VRF pipes with the tray', () => {
    const part = { label: 'L', dx: 10, dy: 3, od: 9, insulated: 30 };
    expect(partOffset('back', part)).toEqual({ dx: 10, dy: 3 });
    expect(partOffset('left', part)).toEqual({ dx: 3, dy: -10 });
    expect(partOffset('right', part)).toEqual({ dx: -3, dy: 10 });
  });
});

describe('side-wall arrangement (walk-in)', () => {
  const services = [duct('SA'), duct('EA'), pipe('LTHW-F'), pipe('LTHW-R'), { id: 'PT', type: 'power-tray', width: 300 }];

  it('puts services on both side walls facing a walkway at least the walk-in width apart', () => {
    const rs = riser(services, { access: 'walk-in', arrangement: 'sides' });
    const p = project(rs, 2);
    p.levels = p.levels.map((l, i) => ({ ...l, ffl: i * 4000, floorToFloor: 4000, slabDepth: 300 }));
    const r = runRiser(p, rs, ctx);
    expect(new Set(r.services.map((s) => s.wall))).toEqual(new Set(['left', 'right']));
    const across = r.results.filter((x) => x.title.includes('across the walkway'));
    expect(across.length).toBeGreaterThan(0);
    for (const a of across) {
      expect(a.achieved!).toBeGreaterThanOrEqual(rec('ACC-02'));
      expect(a.ruleIds).toContain('ACC-02');
    }
    expect(r.walkInZone!.w).toBeGreaterThanOrEqual(rec('ACC-02'));
    expect(r.status).not.toBe('red');
    // Future allowance runs along the side walls: the depth grows.
    expect(r.futureZone!.y).toBeGreaterThan(0);
    expect(r.futureZone!.w).toBe(r.width);
  });

  it('falls back to one row (with a note) for a riser that is not walk-in', () => {
    const r = run(services, { access: 'front', arrangement: 'sides' });
    expect(r.services.every((s) => s.wall === 'back')).toBe(true);
    expect(result(r, 'arrangement')!.tier).toBe('info');
  });

  it('check mode: fills the side walls of an existing walk-in riser', () => {
    const r = run(services, { access: 'walk-in', arrangement: 'sides', mode: 'check', width: 2400, depth: 3000 });
    expect(r.services.every((s) => s.wall !== 'back')).toBe(true);
    expect(result(r, 'fit')!.tier).toBe('green');
  });

  it('services facing each other across the walkway are not "adjacent" (D61)', () => {
    const r = run([pipe('LTHW', 'lthw'), pipe('CHW', 'chw')], { access: 'walk-in', arrangement: 'sides' });
    expect(r.services.map((s) => s.wall).sort()).toEqual(['left', 'right']);
    const cmb = r.results.find((x) => x.check === 'combination' && x.title.startsWith('Not adjacent'));
    expect(cmb?.tier).toBe('green');
    expect(cmb?.ruleIds).toContain('SEG-06');
  });
});

describe('locked positions', () => {
  it('size mode: a locked service stays put, the rest close up round it', () => {
    const free = run([pipe('A'), pipe('B'), pipe('C')]);
    const b = free.services.find((s) => s.id === 'B')!;
    // Lock B well in front of the row.
    const locked = run([pipe('A'), { ...pipe('B'), position: { x: b.cx, y: b.cy + 600 } }, pipe('C')]);
    const lb = locked.services.find((s) => s.id === 'B')!;
    expect([lb.cx, lb.cy]).toEqual([b.cx, b.cy + 600]);
    expect(lb.locked).toBe(true);
    expect(locked.width).toBeLessThan(free.width);
    expect(locked.depth).toBeGreaterThan(free.depth);
    expect(result(locked, 'gen04')!.tier).toBe('amber');
  });

  it('a locked service can be against a side wall', () => {
    const r = run([pipe('A'), { ...pipe('B'), position: { x: 200, y: 600, wall: 'left' } }], { mode: 'check', width: 1500, depth: 1500, access: 'walk-in' });
    expect(r.services.find((s) => s.id === 'B')!.wall).toBe('left');
  });
});

describe('walk-in working space with services on several walls', () => {
  const two = (rs: Riser) => {
    const p = project(rs, 2);
    p.levels = p.levels.map((l, i) => ({ ...l, ffl: i * 4000, floorToFloor: 4000, slabDepth: 300 }));
    return p;
  };

  it('works out the walkway in bands, so a pinch shows its own width', () => {
    const e = envelopeOf(duct('D', 1000, 500), ctx);
    const left = place(e, 0, 0, [], 'left');
    const a = place(e, left.outer.w / 2, 1000, [], 'left');
    const b = place(e, 2000 - left.outer.w / 2, 1500, [], 'right');
    const z = walkInSpace([a, b], 2000, 4000)!;
    expect(z.bands.length).toBeGreaterThan(1);
    expect(z.narrowest).toBe(2000 - a.outer.w - b.outer.w);
    expect(z.w).toBe(2000);
  });

  it('a gap you can stand in (ACC-02 practical) is not double banking (D67)', () => {
    const base = riser([pipe('A'), pipe('B')], { access: 'walk-in', mode: 'check', width: 2000, depth: 3000 });
    const free = runRiser(two(base), base, ctx);
    const a = free.services.find((s) => s.id === 'A')!;
    const bD = free.services.find((s) => s.id === 'B')!.outer.d;
    const at = (gap: number) => {
      const rs = riser([pipe('A'), { ...pipe('B'), position: { x: a.cx, y: a.outer.y + a.outer.d + gap + bD / 2 } }], { access: 'walk-in', mode: 'check', width: 2000, depth: 3000 });
      return runRiser(two(rs), rs, ctx);
    };
    const stand = R.requirement('ACC-02').prac!;
    expect(at(stand).results.find((x) => x.key === 'gen04')!.tier).toBe('green');
    expect(at(stand - 100).results.find((x) => x.key === 'gen04')!.tier).toBe('amber');
  });

  it('locking one service keeps the others on the walls the layout gave them', () => {
    const services = [duct('SA'), duct('EA'), pipe('LTHW-F'), pipe('LTHW-R'), { id: 'PT', type: 'power-tray', width: 300 }];
    const rs = riser(services, { access: 'walk-in', arrangement: 'sides' });
    const free = runRiser(two(rs), rs, ctx);
    const sa = free.services.find((s) => s.id === 'SA')!;
    const locked = riser(
      services.map((s) => (s.id === 'SA' ? { ...s, position: { x: sa.cx, y: sa.cy, wall: sa.wall } } : s)),
      { access: 'walk-in', arrangement: 'sides' },
    );
    const r = runRiser(two(locked), locked, ctx);
    for (const s of free.services) expect(r.services.find((x) => x.id === s.id)!.wall).toBe(s.wall);
  });
});

describe('grouped order (D59)', () => {
  it('puts wet pipework first and electrical last', () => {
    const r = run([{ id: 'PT', type: 'power-tray', width: 300 }, duct('SA'), pipe('LTHW')], { order: 'grouped' });
    expect(r.order).toEqual(['LTHW', 'SA', 'PT']);
    expect(run([{ id: 'PT', type: 'power-tray', width: 300 }, duct('SA'), pipe('LTHW')]).order).toEqual(['PT', 'SA', 'LTHW']);
  });
});

describe('spare capacity (SPEC 6.10)', () => {
  it('finds the largest duct that fits in an existing riser with room to spare', () => {
    const r = run([pipe('A')], { mode: 'check', width: 3000, depth: 2500 });
    const s = r.spare.find((x) => x.probe === 'duct' && x.whole)!;
    expect(s.size).toBe('1200 x 600');
    expect(s.level).toBe('rec');
    expect(result(r, 'spare:duct')!.title).toContain('one more');
    // A power tray can only go next to the LTHW, which SEG-01 keeps apart from cables: said so.
    const tray = r.spare.find((x) => x.probe === 'tray')!;
    expect(tray.size).toBe('600 wide');
    expect(tray.incompatible).toBe(true);
  });

  it('says when nothing fits, and is skipped while dragging', () => {
    const r = run([duct('SA', 1000, 500)], { mode: 'check', width: 1400, depth: 900 });
    expect(r.spare.find((x) => x.probe === 'duct')!.size).toBeNull();
    expect(run([pipe('A')], { mode: 'check', width: 3000, depth: 1500 }, { spare: false }).spare).toEqual([]);
  });

  it('per floor where more fits than over the whole height', () => {
    const r = runRiser(
      project(riser([pipe('A'), { ...duct('SA', 1000, 500), lastLevel: 'L0' }], { mode: 'check', width: 1800, depth: 900 }), 2),
      riser([pipe('A'), { ...duct('SA', 1000, 500), lastLevel: 'L0' }], { mode: 'check', width: 1800, depth: 900 }),
      ctx,
    );
    const floors = r.spare.filter((x) => x.probe === 'duct' && !x.whole);
    expect(floors.length).toBe(1);
    expect(floors[0]!.levels).toEqual(['L1']);
  });
});

describe("options when it doesn't fit (SPEC 6.3)", () => {
  const b2 = loadProject('tests/benchmarks/B2.riser.json');
  const r3 = (extra: Partial<Riser>) => {
    const r = { ...b2.risers[0]!, ...extra };
    return runRiser(b2, r, ctx);
  };

  it('offers the other arrangement, two splits and a squeeze list', () => {
    const r = r3({ maxWidth: 8900, maxDepth: 2000 });
    expect(result(r, 'fit')!.tier).toBe('amber');
    expect(result(r, 'offer:arrangement')!.title).toContain('side walls');
    expect(result(r, 'offer:split')!.title).toContain('mechanical and electrical');
    const sq = result(r, 'offer:squeeze')!;
    expect(sq.achieved!).toBeLessThanOrEqual(8900);
    expect(sq.ruleIds).toContain('DUC-02');
  });

  it('offers nothing when it fits', () => {
    expect(r3({ maxWidth: 9400, maxDepth: 2500 }).results.some((x) => x.key.startsWith('offer:'))).toBe(false);
  });
});
