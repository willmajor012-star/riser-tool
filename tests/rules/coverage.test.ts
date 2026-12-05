/**
 * Rule coverage (SPEC 5.4, CLAUDE.md non-negotiable 1).
 *
 *  - Engine code may not contain a numeric literal that could be a clearance.
 *    Only 0 and 1 are allowed, or a line marked "// not-a-rule: <reason>"
 *    (e.g. a unit conversion). Every other number must come from the rulebook.
 *  - Every rule ID the engine registers exists in the rulebook.
 *  - Every table a rule points to exists.
 *  - Every active rule in a covered topic is checked by the engine, marked
 *    "information only", or listed as deferred to a later phase.
 *  - Every rule ID in a check result is registered for that check, and every
 *    value a result quotes resolves to its rule, parameter, wording or table
 *    cell in the rulebook (run on the benchmark and example projects).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { runProject } from '../../src/engine/index.ts';
import { ENGINE_COVERED_TOPICS, ENGINE_DEFERRED, ENGINE_RULE_USAGE } from '../../src/engine/rule-usage.ts';
import type { ServiceLibrary, ValueSource } from '../../src/engine/types.ts';
import type { Project } from '../../src/project/schema.ts';
import { loadBuiltIn } from '../../src/rules/builtin.ts';

const builtIn = loadBuiltIn();
const ALLOWED = new Set([0, 1]);
const MARKER = '// not-a-rule:';

/** Numeric literals in TypeScript source that aren't allowed. */
export function findRuleLiterals(source: string, fileName = 'x.ts'): { line: number; text: string }[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true);
  const lines = source.split('\n');
  const found: { line: number; text: string }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isNumericLiteral(node) || ts.isBigIntLiteral(node)) {
      const value = Number(node.text.replace(/n$/, ''));
      const line = sf.getLineAndCharacterOfPosition(node.getStart()).line;
      if (!ALLOWED.has(value) && !lines[line]!.includes(MARKER)) found.push({ line: line + 1, text: node.getText() });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? tsFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('no hard-coded clearances in engine code', () => {
  it('the scanner catches a hard-coded clearance (self-check)', () => {
    expect(findRuleLiterals('const wallGap = 25;\nconst n = items.length - 1;')).toEqual([{ line: 1, text: '25' }]);
    expect(findRuleLiterals('const mPerMm = 1000; // not-a-rule: unit conversion')).toEqual([]);
    expect(findRuleLiterals('// a comment with 300 in it\nconst s = "400";')).toEqual([]);
  });

  it('src/engine contains no numeric literals that could be rule values', () => {
    const offenders = tsFiles('src/engine').flatMap((f) => findRuleLiterals(readFileSync(f, 'utf8'), f).map((l) => `${f}:${l.line} ${l.text}`));
    expect(offenders).toEqual([]);
  });
});

describe('rule links', () => {
  const ids = new Set(builtIn.rules.map((r) => r.id));

  it('every rule ID the engine uses exists in the rulebook', () => {
    const unknown = ENGINE_RULE_USAGE.flatMap((u) => u.ruleIds.filter((id) => !ids.has(id)).map((id) => `${u.check}: ${id}`));
    expect(unknown).toEqual([]);
  });

  it('every table a rule points to exists', () => {
    const tables = new Set(builtIn.tables.map((t) => t.id));
    expect(builtIn.rules.flatMap((r) => r.tables.filter((t) => !tables.has(t)).map((t) => `${r.id}: ${t}`))).toEqual([]);
  });
});

describe('rule coverage', () => {
  /**
   * Being cited by a combination row doesn't count as being checked on its own.
   * A rule counts when an engine check reads it, or when it is the rule behind a
   * combination row the engine applies (mapped to service classes, not
   * information only) - e.g. SEG-01 is the "not adjacent" rows.
   */
  const library = JSON.parse(readFileSync('rules/service-types.json', 'utf8')) as ServiceLibrary;
  const applied = builtIn.combinations.filter((c) => { const m = library.combinations[c.id]; return !!m && !('infoOnly' in m); }).flatMap((c) => c.related);
  const checked = new Set([...ENGINE_RULE_USAGE.filter((u) => u.check !== 'combination').flatMap((u) => u.ruleIds), ...applied]);
  const deferred = new Set(ENGINE_DEFERRED.map((d) => d.ruleId));

  it('every active rule in a covered topic is checked, information only, or deferred to a named phase', () => {
    const uncovered = builtIn.rules
      .filter((r) => r.status === 'active' && ENGINE_COVERED_TOPICS.includes(r.topic))
      .filter((r) => !checked.has(r.id) && !r.infoOnly && !deferred.has(r.id))
      .map((r) => r.id);
    expect(uncovered).toEqual([]);
  });

  it('deferred rules exist, are in covered topics, say why, and are not also checked', () => {
    const byId = new Map(builtIn.rules.map((r) => [r.id, r]));
    const bad = ENGINE_DEFERRED.filter((d) => !byId.has(d.ruleId) || !ENGINE_COVERED_TOPICS.includes(byId.get(d.ruleId)!.topic) || !d.why.trim() || checked.has(d.ruleId)).map((d) => d.ruleId);
    expect(bad).toEqual([]);
  });
});

describe('every value in a check result is linked to the rulebook', () => {
  const library = JSON.parse(readFileSync('rules/service-types.json', 'utf8')) as ServiceLibrary;
  const combos = new Set(builtIn.combinations.map((c) => c.id));
  const registered = new Map(ENGINE_RULE_USAGE.map((u) => [u.check, new Set(u.ruleIds)]));
  const byId = new Map(builtIn.rules.map((r) => [r.id, r]));
  const tables = new Map(builtIn.tables.map((t) => [t.id, t]));

  const numbersIn = (v: unknown): number[] => (typeof v === 'number' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(numbersIn) : []);
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

  function resolves(s: ValueSource, project: Project): string | null {
    if (s.kind === 'input') {
      return project.risers.some((r) => r.services.some((x) => x.id === s.serviceId)) ? null : `input from unknown service ${s.serviceId}`;
    }
    const rule = byId.get(s.ruleId);
    if (!rule) return `unknown rule ${s.ruleId}`;
    switch (s.kind) {
      case 'rule': {
        const field = s.field === 'practical' && rule.practical.parsed.kind === 'same-as-recommended' ? 'recommended' : s.field;
        return numbersIn(rule[field].parsed).some((n) => near(n, s.value)) ? null : `${s.ruleId} ${s.field} is not ${s.value}`;
      }
      case 'param':
        return rule.params.some((p) => p.key === s.param && near(p.value, s.value)) ? null : `${s.ruleId} has no parameter ${s.param} = ${s.value}`;
      case 'condition':
        return rule.applies.conditions.some((c) => c.subject === s.subject && near(c.value, s.value)) ? null : `${s.ruleId} has no condition ${s.subject} ${s.value}`;
      case 'table': {
        const t = tables.get(s.table);
        if (!t) return `unknown table ${s.table}`;
        if (!rule.tables.includes(s.table)) return `${s.ruleId} doesn't point to table ${s.table}`;
        const ci = t.columns.findIndex((c) => c.key === s.column);
        const cell = t.rows[s.row]?.[ci];
        return ci >= 0 && numbersIn(typeof cell === 'string' ? cell.match(/-?\d+(?:\.\d+)?/g)?.map(Number) : cell).some((n) => near(n, s.value)) ? null : `${s.table} row ${s.row} ${s.column} is not ${s.value}`;
      }
    }
  }

  const projects: [string, (p: Project) => Project][] = [
    ['tests/benchmarks/B1.riser.json', (p) => p],
    ['tests/benchmarks/B2.riser.json', (p) => p],
    ['tests/benchmarks/B3.riser.json', (p) => p],
    ['examples/mixed-riser.riser.json', (p) => p],
    ['examples/mixed-riser.riser.json', (p) => ({ ...p, risers: p.risers.map((r) => ({ ...r, ductCheck: 'annex-b' as const })) })],
    // Phase 5: sizes from airflow and flow (some sized, some checked) and the outline check.
    [
      'tests/benchmarks/B2.riser.json',
      (p) => ({
        ...p,
        risers: p.risers.map((r) => ({
          ...r,
          areaServed: 900,
          airSupply: 2.4,
          airExtract: 2.4,
          services: r.services.map((s) =>
            s.type === 'supply' ? { ...s, airflow: 2.4, width: undefined, depth: undefined } : s.type === 'extract' ? { ...s, airflow: 2.4 } : s.type === 'chw' ? { ...s, flow: 12, dn: undefined } : s.type === 'lthw' ? { ...s, flow: 6 } : s,
          ),
        })),
      }),
    ],
  ];

  it.each(projects.map(([f, tweak], i) => [`${f}${i === 4 ? ' (Annex B)' : i === 5 ? ' (capacity and outline)' : ''}`, f, tweak] as const))('%s', (_label, file, tweak) => {
    const project = tweak(JSON.parse(readFileSync(file, 'utf8')) as Project);
    const run = runProject(project, builtIn, library);
    const problems: string[] = [];
    for (const r of run.risers) {
      for (const c of r.results) {
        const reg = registered.get(c.check);
        if (!reg) problems.push(`${c.key}: check '${c.check}' isn't registered in rule-usage.ts`);
        for (const id of c.ruleIds) {
          const ok = c.check === 'combination' && id.startsWith('CMB-') ? combos.has(id) : !!reg?.has(id);
          if (!ok) problems.push(`${c.key}: ${id} isn't registered for '${c.check}'`);
        }
        for (const s of c.sources) {
          const why = resolves(s, project);
          if (why) problems.push(`${c.key}: ${why}`);
        }
        if ((c.recommended !== undefined || c.practical !== undefined) && !c.ruleIds.length) problems.push(`${c.key}: quotes a value but names no rule`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('every rulebook combination is mapped to service classes, and every mapping names a real combination', () => {
    const mapped = new Set(Object.keys(library.combinations));
    expect([...combos].filter((id) => !mapped.has(id))).toEqual([]);
    expect([...mapped].filter((id) => !combos.has(id))).toEqual([]);
  });
});
