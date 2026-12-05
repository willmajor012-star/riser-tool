/** "What moved" after a rule change, and "where used" (SPEC 5.2). */
import { describe, expect, it } from 'vitest';
import { runProject } from '../../src/engine/index.ts';
import { compareSnapshots, snapshot, whereUsed } from '../../src/engine/moves.ts';
import { createCompany, editRule } from '../../src/rules/company.ts';
import { builtIn, library, loadProject } from './helpers.ts';

const b3 = loadProject('tests/benchmarks/B3.riser.json');

describe('what moved', () => {
  it('nothing moves when nothing changes', () => {
    const a = snapshot(runProject(b3, builtIn, library).risers);
    expect(compareSnapshots(a, snapshot(runProject(b3, builtIn, library).risers))).toEqual([]);
  });

  it('a tighter company value turns the amber CHW gap red', () => {
    const before = snapshot(runProject(b3, builtIn, library).risers);
    const company = editRule(createCompany(builtIn), 'PIP-01', { practical: 50 }, 'No squeezing on this client').doc;
    const moves = compareSnapshots(before, snapshot(runProject(b3, builtIn, library, company).risers));
    expect(moves.find((m) => m.key === 'gap:CHW-F:CHW-R')).toMatchObject({ riserId: 'R2', from: 'amber', to: 'red' });
    expect(moves[0]!.to).toBe('red'); // worst first
  });

  it('a project override moves checks the same way', () => {
    const before = snapshot(runProject(b3, builtIn, library).risers);
    const p = structuredClone(b3);
    p.rules.overrides.push({ ruleId: 'ACC-10', field: 'practical', value: { text: 2000, parsed: { kind: 'number', value: 2000 } }, defaultValue: { text: 690, parsed: { kind: 'number', value: 690 } }, reason: 'Walk-in accepted', when: '2026-12-06' });
    const moves = compareSnapshots(before, snapshot(runProject(p, builtIn, library).risers));
    expect(moves.find((m) => m.key === 'acc10')).toMatchObject({ from: 'red', to: 'amber' });
  });
});

describe('where used', () => {
  it('lists the checks in the open project that cite a rule', () => {
    const run = runProject(b3, builtIn, library);
    const uses = whereUsed(run.risers, 'PIP-01');
    expect(uses.map((u) => u.check.key)).toContain('gap:CHW-F:CHW-R');
    expect(whereUsed(run.risers, 'ELE-01')).toEqual([]);
  });
});
