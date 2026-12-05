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

for (const name of ['B1', 'B3']) {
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
  it('B1: wet riser sized in one row, hot and chilled kept apart, cold water insulated, soil couplings allowed for', () => {
    const [r] = run('B1');
    expect(r!.size).toEqual({ width: 1596, depth: 270 });
    expect(r!.order).toEqual(['LTHW-F', 'LTHW-R', 'DCWS', 'CHW-F', 'CHW-R', 'SOIL', 'SPR']);
    expect(r!.counts.red).toBe(0);
    expect(r!.counts['needs-value']).toBe(0);
    const cited = new Set(r!.results.flatMap((c) => c.rules));
    for (const id of ['PIP-12', 'PIP-13', 'PIP-14']) expect(cited).toContain(id);
  });

  it('B3: existing riser - new CHW fits squeezed, deep services need walk-in access', () => {
    const [r] = run('B3');
    const tier = (key: string) => r!.results.find((c) => c.key === key)?.tier;
    expect(tier('acc10')).toBe('red');
    expect(tier('gap:CHW-F:CHW-R')).toBe('amber');
    expect(tier('gap:CHW2-F:CHW2-R')).toBe('amber');
    expect(tier('cmb:CMB-01')).toBe('green');
    expect(tier('future')).toBe('green');
  });
});
