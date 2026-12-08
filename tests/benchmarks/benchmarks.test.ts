/**
 * Benchmark projects (SPEC 11). Each run is compared with its saved expected
 * results (Bx.expected.json). Those are PROVISIONAL until Will has reviewed
 * them; once reviewed, set "status" to "locked" in the file.
 *
 * To rewrite the provisional expected results after a deliberate change:
 *   npm run benchmarks:update
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runProject } from '../../src/engine/index.ts';
import type { RiserResult } from '../../src/engine/types.ts';
import { builtIn, library, loadProject } from '../engine/helpers.ts';

const UPDATE = process.env.UPDATE_BENCHMARKS === '1';

function summary(r: RiserResult) {
  return {
    riser: r.riserId,
    mode: r.mode,
    size: { width: Math.round(r.width), depth: Math.round(r.depth) },
    squeezed: r.sizePractical ?? null,
    order: r.order,
    status: r.status,
    counts: r.counts,
    results: r.results.map((c) => ({
      key: c.key,
      tier: c.tier,
      achieved: c.achieved === undefined ? null : Math.round(c.achieved),
      recommended: c.recommended ?? null,
      practical: c.practical ?? null,
      rules: c.ruleIds,
      levels: c.levels.length,
    })),
  };
}

function run(name: string) {
  const run = runProject(loadProject(`tests/benchmarks/${name}.riser.json`), builtIn, library);
  return run.risers.map(summary);
}

for (const name of ['B1', 'B2', 'B3']) {
  describe(`benchmark ${name}`, () => {
    it('matches its expected results', () => {
      const actual = run(name);
      const file = `tests/benchmarks/${name}.expected.json`;
      const saved = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { status: string; risers: unknown }) : null;
      if (UPDATE || !saved) {
        if (saved?.status === 'locked') throw new Error(`${name} expected results are locked (reviewed by Will). Unlock them deliberately before updating.`);
        writeFileSync(file, `${JSON.stringify({ status: "provisional - awaiting Will's review", note: 'Engine output saved for comparison. Change status to "locked" once reviewed.', risers: actual }, null, 2)}\n`);
        return;
      }
      expect(actual).toEqual(saved.risers);
    });
  });
}

describe('benchmark key results', () => {
  it('B1: wet riser sized in one row, hot and chilled kept apart, fire-stopped seal spacing at every floor', () => {
    const [r] = run('B1');
    expect(r!.size).toEqual({ width: 1975, depth: 361 });
    expect(r!.order).toEqual(['LTHW-F', 'LTHW-R', 'DCWS', 'CHW-F', 'CHW-R', 'SOIL', 'SPR']);
    expect(r!.counts.red).toBe(0);
    expect(r!.counts['needs-value']).toBe(0);
    const cited = new Set(r!.results.flatMap((c) => c.rules));
    for (const id of ['PIP-12', 'PIP-13', 'PIP-14', 'FIR-08', 'FIR-09', 'SLB-01']) expect(cited).toContain(id);
    const [b1] = runProject(loadProject('tests/benchmarks/B1.riser.json'), builtIn, library).risers;
    expect(b1!.openings.map((o) => [o.mode, Math.round(o.width), Math.round(o.depth), o.levels.length])).toEqual([['multi', 1717, 360, 7]]);
  });

  it('B2: mixed walk-in riser - ducts, pipes, three VRF trays, busbar and trays in one row, walkway in front', () => {
    const [r] = run('B2');
    expect(r!.size).toEqual({ width: 9301, depth: 1970 });
    expect(r!.squeezed).toEqual({ width: 8401, depth: 1520 }); // practical future allowance 10% (D93)
    expect(r!.counts.red).toBe(0);
    expect(r!.counts['needs-value']).toBe(0);
    const tier = (key: string) => r!.results.find((c) => c.key === key)?.tier;
    expect(tier('cmb:CMB-01')).toBe('green');
    expect(tier('cmb:CMB-03')).toBe('green');
    expect(tier('gap:PT-2:DT')).toBe('green');
    expect(tier('fir07:SA')).toBe('green');
    expect(tier('tray:VRF-1')).toBe('green');
    expect(tier('door-swing')).toBe('green');
    const cited = new Set(r!.results.flatMap((c) => c.rules));
    for (const id of ['ACC-01', 'ACC-02', 'ACC-03', 'ACC-05', 'ELE-04', 'ELE-05', 'ELE-11', 'ELE-13', 'REF-06', 'REF-10', 'FIR-04', 'FIR-05', 'DUC-23', 'SLB-04', 'VEN-02', 'CAP-03']) expect(cited).toContain(id);
  });

  it('B3: existing riser - new CHW and tenant VRF fit squeezed, no spare wall left, deep services need walk-in access', () => {
    const [r] = run('B3');
    const tier = (key: string) => r!.results.find((c) => c.key === key)?.tier;
    expect(tier('fit')).toBe('green');
    expect(tier('acc10')).toBe('red');
    expect(tier('gap:CHW-F:CHW-R')).toBe('amber');
    expect(tier('gap:CHW2-F:CHW2-R')).toBe('amber');
    expect(tier('cmb:CMB-01')).toBe('green');
    expect(tier('tray:VRF')).toBe('amber');
    expect(tier('ref13:VRF')).toBe('info');
    expect(tier('future')).toBe('red');
  });
});
