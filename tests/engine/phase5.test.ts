/**
 * Phase 5 engine: capacity to size (CAP-01, CAP-02; SPEC 6.9) and the outline
 * check (OUT-01 to OUT-03; SPEC 6.11). Expected sizes are worked out here from
 * the rulebook's tables and parameters, not typed in.
 */
import { describe, expect, it } from 'vitest';
import { runRiser } from '../../src/engine/riser.ts';
import type { Riser, Service } from '../../src/project/schema.ts';
import { ctx, project, riser } from './helpers.ts';

const R = ctx.rules;
const run = (services: Service[], extra: Partial<Riser> = {}, levels = 2) => {
  const r = riser(services, extra);
  const p = project(r, levels);
  p.levels = p.levels.map((l, i) => ({ ...l, ffl: i * 4000, floorToFloor: 4000, slabDepth: 300 }));
  return runRiser(p, r, ctx);
};
const cap = (r: ReturnType<typeof run>, id: string) => r.results.find((x) => x.key === `cap:${id}`)!;
const column = (table: string, key: string) => {
  const t = R.table(table);
  const ci = t.columns.findIndex((c) => c.key === key);
  return t.rows.map((row) => Number(row[ci]));
};

describe('duct size from airflow (CAP-01)', () => {
  const v = R.requirement('CAP-01');
  const sides = column('duct_rect_sizes_en1505', 'side_mm');
  const aspect = R.param('CAP-01', 'max_aspect')!.value;

  it('sizes a rectangular duct to the smallest standard size with enough area at the recommended velocity', () => {
    const q = 2.4;
    const r = run([{ id: 'SA', type: 'supply', airflow: q }]);
    const [w, d] = r.sized.SA!.split(' x ').map(Number) as [number, number];
    expect(sides).toContain(w);
    expect(sides).toContain(d);
    expect((w * d) / 1e6).toBeGreaterThanOrEqual(q / v.rec!);
    expect(Math.max(w, d) / Math.min(w, d)).toBeLessThanOrEqual(aspect);
    // No standard pair within the aspect limit has a smaller area that still works.
    const smaller = sides.flatMap((a) => sides.map((b) => [a, b])).filter(([a, b]) => a! * b! < w * d && (a! * b!) / 1e6 >= q / v.rec! && Math.max(a!, b!) / Math.min(a!, b!) <= aspect);
    expect(smaller).toEqual([]);
    expect(cap(r, 'SA').title).toContain('practical');
    // The plan uses the size chosen.
    expect(r.services.find((s) => s.id === 'SA')!.body.w).toBe(w);
  });

  it('keeps a side you give and sizes the other', () => {
    const r = run([{ id: 'EA', type: 'extract', airflow: 2.4, depth: 400 }]);
    expect(r.sized.EA).toMatch(/ x 400$/);
  });

  it('sizes a circular duct to a BS EN 1506 diameter', () => {
    const q = 0.5;
    const r = run([{ id: 'C', type: 'supply', shape: 'circular', airflow: q }]);
    const d = Number(r.sized.C!.replace(' dia', ''));
    expect(column('duct_circular_sizes_en1506', 'diameter_mm')).toContain(d);
    expect((Math.PI * d * d) / 4 / 1e6).toBeGreaterThanOrEqual(q / v.rec!);
  });

  it('checks the velocity when a size is given as well', () => {
    const green = run([{ id: 'V', type: 'supply', airflow: 2.4, width: 1000, depth: 400 }]);
    expect(cap(green, 'V').achieved).toBe(6);
    expect(cap(green, 'V').tier).toBe('green');
    const amber = run([{ id: 'V', type: 'supply', airflow: 2.8, width: 1000, depth: 400 }]);
    expect(cap(amber, 'V').tier).toBe('amber');
    const red = run([{ id: 'V', type: 'supply', airflow: 4, width: 1000, depth: 400 }]);
    expect(cap(red, 'V').tier).toBe('red');
  });
});

describe('pipe size from flow (CAP-02)', () => {
  it('sizes a steel pipe: the smallest within the Pa/m and the velocity limit for its size', () => {
    const r = run([{ id: 'CHW', type: 'chw', flow: 12 }]);
    expect(r.sized.CHW).toBe('DN100');
    const c = cap(r, 'CHW');
    const dp = Number(/(\d+) Pa\/m/.exec(c.title)![1]);
    expect(dp).toBeLessThanOrEqual(R.requirement('CAP-02').rec!);
    // DN80 is too small: its pressure drop is checked red.
    const dn80 = run([{ id: 'CHW', type: 'chw', flow: 12, dn: 80 }]);
    expect(cap(dn80, 'CHW').tier).toBe('red');
    expect(cap(dn80, 'CHW').achieved!).toBeGreaterThan(R.requirement('CAP-02').prac!);
    expect(cap(run([{ id: 'CHW', type: 'chw', flow: 12, dn: 100 }]), 'CHW').tier).toBe('green');
  });

  it('checks a steel pipe entered by its outside diameter instead of resizing it', () => {
    // 21.3 OD is DN15: 10 l/s is far too much for it, and the plan keeps the 21.3 OD.
    const r = run([{ id: 'H', type: 'lthw', flow: 10, od: 21.3 }]);
    expect(r.sized.H).toBeUndefined();
    expect(cap(r, 'H').tier).toBe('red');
    expect(r.services.find((p) => p.id === 'H')!.envelope.facts.service.dn).toBeUndefined();
    // An OD that isn't in the table is not checked, and not resized either.
    const odd = run([{ id: 'H', type: 'lthw', flow: 1, od: 50 }]);
    expect(odd.sized.H).toBeUndefined();
    expect(cap(odd, 'H').title).toContain('not checked');
  });

  it('applies the lower velocity limit up to the size threshold', () => {
    // 2.5 l/s in DN50 is about 1.1 m/s, over the 1.0 m/s limit for 50 and below, so DN65.
    expect(run([{ id: 'LTHW', type: 'lthw', flow: 2.5 }]).sized.LTHW).toBe('DN65');
  });

  it('sizes copper by outside diameter from the BS EN 1057 table', () => {
    const r = run([{ id: 'CW', type: 'dcws', flow: 0.8 }]);
    expect(r.sized.CW).toMatch(/^\d+ mm copper$/);
    expect(column('copper_wall_en1057', 'od_mm')).toContain(Number(r.sized.CW!.split(' ')[0]));
  });

  it('leaves types that are not sized from flow alone (drainage, sprinklers)', () => {
    const r = run([{ id: 'S', type: 'soil', flow: 3, dn: 100 }]);
    expect(r.results.some((x) => x.key === 'cap:S')).toBe(false);
  });
});

describe('outline check, Stage 1-2 (OUT-01 to OUT-03)', () => {
  it('works out the air and piped/electrical space from the area served and the airflows', () => {
    const r = run([], { areaServed: 800, airSupply: 3, airExtract: 2.6 }, 8);
    const out01 = r.results.find((x) => x.key === 'out01')!;
    expect(out01.achieved).toBeCloseTo((3 + 2.6) / R.requirement('OUT-01').rec!, 2);
    const out02 = r.results.find((x) => x.key === 'out02')!;
    const volume = 800 * 8 * 4; // m2 x levels x 4 m floor to floor
    expect(out02.achieved).toBeCloseTo((volume / 5000) * R.requirement('OUT-02').rec!, 2);
    expect(r.results.find((x) => x.key === 'out03')!.tier).toBe('green');
    expect(r.results.find((x) => x.key === 'outline')!.tier).toBe('info');
  });

  it('flags a riser serving more floor area than OUT-03, and checks an existing riser against the outline area', () => {
    const r = run([], { areaServed: 1500, airSupply: 2, mode: 'check', width: 1200, depth: 800 }, 4);
    expect(r.results.find((x) => x.key === 'out03')!.tier).toBe('red');
    const o = r.results.find((x) => x.key === 'outline')!;
    expect(o.achieved).toBeCloseTo(0.96, 2);
    expect(o.tier).toBe('red');
  });

  it('says nothing when no outline inputs are given', () => {
    expect(run([]).results.some((x) => x.check === 'outline')).toBe(false);
  });
});
