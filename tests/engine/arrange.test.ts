/** Squeezed layouts (D93), a typed riser size (D94) and typed gaps (D96). */
import { describe, expect, it } from 'vitest';
import { runProject } from '../../src/engine/index.ts';
import { setGap } from '../../src/project/arrange.ts';
import type { Project } from '../../src/project/schema.ts';
import { builtIn, library, loadProject } from './helpers.ts';

const b = (id: string) => loadProject(`tests/benchmarks/${id}.riser.json`);
const run = (p: Project) => runProject(p, builtIn, library).risers[0]!;

describe('squeezed is a riser setting (D93)', () => {
  it('lays the riser out at practical gaps, with the practical future allowance', () => {
    const p = b('B2');
    const rec = run(p);
    p.risers[0]!.squeeze = true;
    const sq = run(p);
    expect([sq.width, sq.depth]).toEqual([rec.sizePractical!.width, rec.sizePractical!.depth]);
    expect(sq.sizeRecommended).toEqual({ width: rec.width, depth: rec.depth });
    // The gaps in the layout are now the practical ones: the ducts sit 300 apart, not 400.
    const gap = sq.results.find((x) => x.key === 'gap:EA:LTHW-F')!;
    expect(Math.round(gap.achieved!)).toBe(gap.practical);
    expect(gap.tier).toBe('amber');
  });
});

describe('a typed riser size (D94)', () => {
  it('fits the services in at practical gaps when the recommended ones do not fit', () => {
    const p = b('B2');
    const rec = run(p);
    const r = p.risers[0]!;
    r.mode = 'check';
    r.width = rec.sizePractical!.width;
    r.depth = rec.depth;
    const res = run(p);
    expect(res.results.find((x) => x.key === 'fit')!.tier).toBe('green');
  });
});

describe('typing a gap (D96)', () => {
  it('a gap between two services in a row moves the second and everything past it, and locks the layout', () => {
    const p = b('B1');
    const res = run(p);
    const r = p.risers[0]!;
    const x = (id: string, rr = res) => rr.services.find((s) => s.id === id)!.cx;
    const dim = { key: 'gap:LTHW-R:DCWS', x1: 0, y1: 50, x2: 100, y2: 50, value: 100 };
    const out = setGap(r, res.services, dim, 60, res.width, res.mode);
    expect(out.ok).toBe(true);
    expect(r.services.every((s) => s.position)).toBe(true);
    const after = run(p);
    expect(x('LTHW-R', after)).toBeCloseTo(x('LTHW-R'), 1);
    expect(x('DCWS', after)).toBeCloseTo(x('DCWS') - 40, 1);
    expect(x('SPR', after)).toBeCloseTo(x('SPR') - 40, 1);
    expect(Math.round(after.results.find((k) => k.key === 'gap:LTHW-R:DCWS')!.achieved!)).toBe(60);
    // The riser shrinks to suit (Size it).
    expect(after.width).toBeLessThan(res.width);
  });

  it('a gap the tool sets itself, or the walkway, says what to change instead', () => {
    const p = b('B1');
    const res = run(p);
    const r = p.risers[0]!;
    const right = setGap(r, res.services, { key: 'wall:SPR:right', x1: 0, y1: 0, x2: 100, y2: 0, value: 358 }, 100, res.width, 'size');
    expect(right.ok).toBe(false);
    expect(setGap(r, res.services, { key: 'gap:A:B', x1: 0, y1: 0, x2: 1, y2: 0, value: 1, across: true }, 1, res.width, 'size').ok).toBe(false);
    expect(r.services.some((s) => s.position)).toBe(false);
  });
});
